// The lobby's copy of the rooms, in D1. Each room keeps its own people and says here what the
// lobby shows of it, so a list opens without waking a single room.
import type { ListedRoom } from 'engine/rooms';
import { CAPS, DAY } from './caps';

/** How long a deleted room stays in the lists of those who had joined it. */
const STRUCK_DAYS = 30;

/** What a room says of itself. */
export interface Copy {
	id: string;
	name: string;
	owner: string;
	/** When someone came or left, or null when that isn't what is new. */
	played: number | null;
	people: { id: string; name: string; gm: boolean; here: boolean }[];
}

/** Lists a room about to be made, unless this person has `most` already. */
export async function reserve(
	db: D1Database,
	room: { id: string; owner: string; ends?: number },
	most: number
): Promise<boolean> {
	// One statement, so two rooms made at once can't both be the twentieth.
	const { meta } = await db
		.prepare(
			`INSERT INTO room (id, name, owner, made, ends) SELECT ?1, '', ?2, ?3, ?4
			 WHERE (SELECT count(*) FROM room WHERE owner = ?2 AND gone IS NULL) < ?5`
		)
		.bind(room.id, room.owner, Date.now(), room.ends ?? null, most)
		.run();
	return meta.changes > 0;
}

export async function unreserve(db: D1Database, id: string): Promise<void> {
	await db.prepare('DELETE FROM room WHERE id = ?').bind(id).run();
}

/** Lists the room under its new owner, unless they have `most` already. */
export async function take(
	db: D1Database,
	id: string,
	owner: string,
	most: number
): Promise<boolean> {
	const { meta } = await db
		.prepare(
			`UPDATE room SET owner = ?2 WHERE id = ?1
			 AND (SELECT count(*) FROM room WHERE owner = ?2 AND gone IS NULL) < ?3`
		)
		.bind(id, owner, most)
		.run();
	return meta.changes > 0;
}

/** Keeps what a room says. The whole of it each time, so one that got lost is made good. */
export async function keepCopy(db: D1Database, room: Copy): Promise<void> {
	await db.batch([
		db
			.prepare(
				`INSERT INTO room (id, name, owner, made, played) VALUES (?1, ?2, ?3, ?4, ?5)
				 ON CONFLICT (id) DO UPDATE SET name = excluded.name, owner = excluded.owner,
				 played = coalesce(excluded.played, played)`
			)
			.bind(room.id, room.name, room.owner, Date.now(), room.played),
		// Only the rows that differ are written, since each one counts against the day's.
		db
			.prepare(
				`INSERT INTO member (room, person, name, gm, here)
				 SELECT ?1, value ->> 'id', value ->> 'name', value ->> 'gm', value ->> 'here'
				 FROM json_each(?2) WHERE true
				 ON CONFLICT (room, person) DO UPDATE SET name = excluded.name, gm = excluded.gm,
				 here = excluded.here, forgot = forgot AND NOT excluded.here
				 WHERE (name, gm, here) IS NOT (excluded.name, excluded.gm, excluded.here)`
			)
			.bind(room.id, JSON.stringify(room.people))
	]);
}

interface Row {
	id: string;
	name: string;
	role: ListedRoom['role'];
	by: string | null;
	made: number;
	played: number | null;
	ends: number | null;
	gone: number | null;
	here: string;
}

/** The rooms someone made or joined; for an admin with `all`, everyone's. */
export async function listRooms(
	db: D1Database,
	person: string,
	all = false
): Promise<ListedRoom[]> {
	const now = Date.now();
	const mine = all
		? `room r LEFT JOIN member m ON m.room = r.id AND m.person = ?1 WHERE r.gone IS NULL`
		: `member m JOIN room r ON r.id = m.room WHERE m.person = ?1 AND NOT m.forgot`;
	const { results } = await db
		.prepare(
			`SELECT r.id, r.name, r.made, r.played, r.ends, r.gone,
			 CASE WHEN r.owner = ?1 THEN 'owner' WHEN m.gm THEN 'gm' WHEN m.person IS NULL THEN 'admin'
			 ELSE 'player' END AS role,
			 (SELECT name FROM member WHERE room = r.id AND person = r.owner) AS "by",
			 (SELECT json_group_array(name) FROM member WHERE room = r.id AND here) AS here
			 FROM ${mine} ORDER BY coalesce(r.played, r.made) DESC LIMIT ?2`
		)
		.bind(person, CAPS.listed)
		.all<Row>();
	return results.map((r) => {
		const gone = !!r.gone || (!!r.ends && r.ends <= now);
		// A room that was cut off never said that its people left. Nobody plays a whole day on end.
		const live = !gone && now - (r.played ?? 0) < DAY;
		return {
			id: r.id,
			name: r.name,
			role: r.role,
			by: r.by ?? '',
			made: r.made,
			here: live ? (JSON.parse(r.here) as string[]) : [],
			...(r.played && { played: r.played }),
			...(r.ends && { ends: r.ends }),
			...(gone && { gone })
		};
	});
}

/** Takes a room off someone's list, until they open it again. Its owner's stays. */
export async function forget(db: D1Database, id: string, person: string): Promise<void> {
	await db
		.prepare(
			`UPDATE member SET forgot = 1 WHERE room = ?1 AND person = ?2
			 AND NOT EXISTS (SELECT 1 FROM room WHERE id = ?1 AND owner = ?2 AND gone IS NULL)`
		)
		.bind(id, person)
		.run();
}

/** Strikes a deleted room from the list of whoever deleted it, and through on everyone else's. */
export async function bury(db: D1Database, id: string, by?: string): Promise<void> {
	const now = Date.now();
	const old = now - STRUCK_DAYS * DAY;
	await db.batch([
		db.prepare('UPDATE room SET gone = ? WHERE id = ? AND gone IS NULL').bind(now, id),
		db.prepare('DELETE FROM member WHERE room = ? AND person = ?').bind(id, by ?? ''),
		db
			.prepare(
				'DELETE FROM member WHERE room IN (SELECT id FROM room WHERE gone IS NOT NULL AND gone < ?)'
			)
			.bind(old),
		db.prepare('DELETE FROM room WHERE gone IS NOT NULL AND gone < ?').bind(old)
	]);
}
