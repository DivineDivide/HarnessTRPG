import { svgPicture } from 'engine/svg';
import { refuse, type Route } from '.';
import { database } from '../database';
import { say } from '../say';
import type { Pictures } from '../site';
import { json } from './json';

const PICTURES = '/api/pictures';
const NAME = /^\/api\/pictures\/([0-9a-f]{64}\.(webp|png|jpg|gif|svg))$/;
/** Bytes of one picture. The page sends far less, since it shrinks each first. */
const BIGGEST = 4_000_000;
/** Bytes of all one person's pictures. */
export const EACH_KEEPS = 50_000_000;
/** How often one write to the store is tried. */
const TRIES = 3;

const TYPE: Record<string, string> = {
	webp: 'image/webp',
	png: 'image/png',
	jpg: 'image/jpeg',
	gif: 'image/gif',
	svg: 'image/svg+xml'
};

/** What the bytes are, whatever they are said to be; undefined is no picture. */
export function kindOf(bytes: Uint8Array): string | undefined {
	const head = String.fromCharCode(...bytes.subarray(0, 12));
	if (/^RIFF[^]{4}WEBP/.test(head)) return 'webp';
	if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
	if (head.startsWith('\xff\xd8\xff')) return 'jpg';
	if (/^GIF8[79]a/.test(head)) return 'gif';
	try {
		svgPicture(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
		return 'svg';
	} catch {
		return undefined;
	}
}

async function hash(bytes: Uint8Array): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Counts a picture among this person's, once however often they send it; false when it would
 * be more than each may keep. One statement adds up and counts, so two pictures sent at once
 * can't both take the last room.
 */
async function counted(db: D1Database, who: string, name: string, bytes: number): Promise<boolean> {
	const [, kept] = await db.batch([
		db
			.prepare(
				`INSERT OR IGNORE INTO picture SELECT ?1, ?2, ?3
				 WHERE ?3 + (SELECT coalesce(sum(bytes), 0) FROM picture WHERE person = ?1) <= ?4`
			)
			.bind(who, name, bytes, EACH_KEEPS),
		db.prepare('SELECT 1 FROM picture WHERE person = ? AND name = ?').bind(who, name)
	]);
	return kept.results.length > 0;
}

async function listed(db: D1Database, who: string): Promise<Pictures> {
	const { results } = await db
		.prepare('SELECT name, bytes FROM picture WHERE person = ? ORDER BY bytes DESC, name')
		.bind(who)
		.all<{ name: string; bytes: number }>();
	return {
		pictures: results.map(({ name, bytes }) => ({ name, address: `${PICTURES}/${name}`, bytes })),
		bytes: results.reduce((sum, p) => sum + p.bytes, 0),
		most: EACH_KEEPS
	};
}

/** A row when anybody counts a picture. `who` comes first: a name alone has no index. */
const counting = (db: D1Database, who: string, name: string) =>
	db
		.prepare(
			`SELECT 1 FROM picture WHERE person = ?1 AND name = ?2
			 UNION ALL SELECT 1 FROM picture WHERE name = ?2 LIMIT 1`
		)
		.bind(who, name);

/** R2 takes one write a second of one name and refuses the next, so a refused one waits. */
async function patiently(write: () => Promise<unknown>): Promise<void> {
	for (let tries = 1; ; tries++) {
		try {
			await write();
			return;
		} catch (e) {
			if (tries === TRIES) throw e;
			await new Promise((r) => setTimeout(r, 1100));
		}
	}
}

/**
 * Stores a picture that is counted and deletes one that isn't. Count and store can't change as
 * one, so whoever changes either looks at both again, and undoes what another request has made
 * wrong meanwhile. `kept` is whether anybody counted it at the caller's own change to the count.
 */
async function settle(
	store: R2Bucket,
	name: string,
	count: D1PreparedStatement,
	kept: boolean,
	bytes?: Uint8Array | ArrayBuffer
): Promise<void> {
	for (;;) {
		if (kept) {
			// Without its bytes it is somebody else's: they stored it, or are about to.
			if (!bytes || (await store.head(name))) return;
			const again = bytes;
			await patiently(() => store.put(name, again));
		} else {
			const stored = await store.get(name);
			if (!stored) return;
			bytes = await stored.arrayBuffer();
			await patiently(() => store.delete(name));
		}
		kept = (await count.all()).results.length > 0;
	}
}

/**
 * Takes a picture out of this person's count; false when it isn't in it. The last to count one
 * deletes it first and is uncounted after, so that what fails or is cut off halfway errs towards
 * counted: it stays in their list, to remove again.
 */
async function removed(db: D1Database, store: R2Bucket, who: string, name: string) {
	// One step, so that two people who remove it at once can't each leave it to the other.
	const [left, mine] = await db.batch([
		db
			.prepare(
				`DELETE FROM picture WHERE person = ? AND name = ? AND EXISTS
				 (SELECT 1 FROM picture o WHERE o.name = picture.name AND o.person <> picture.person)
				 RETURNING 1`
			)
			.bind(who, name),
		db.prepare('SELECT 1 FROM picture WHERE person = ? AND name = ?').bind(who, name)
	]);
	if (left.results.length) return true;
	if (!mine.results.length) return false;
	// Held to put back: whoever sends it just now may have seen it stored, and stores nothing.
	const bytes = await (await store.get(name))?.arrayBuffer();
	if (bytes) await patiently(() => store.delete(name));
	const count = counting(db, who, name);
	const [, kept] = await db.batch([
		db.prepare('DELETE FROM picture WHERE person = ? AND name = ?').bind(who, name),
		count
	]);
	await settle(store, name, count, kept.results.length > 0, bytes);
	return true;
}

export const pictures: Route = async (request, env, { path, who }) => {
	const { method } = request;
	const asked = NAME.exec(path);
	if (asked && method === 'GET') {
		const picture = await env.PICTURES.get(asked[1]);
		if (!picture) return refuse(say('There is no such picture.'), 404);
		return new Response(picture.body, {
			headers: {
				'content-type': TYPE[asked[2]],
				'x-content-type-options': 'nosniff',
				'cache-control': 'public, max-age=31536000, immutable',
				// An SVG opened by its own address is a page of this site, so it may do nothing.
				'content-security-policy':
					"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox"
			}
		});
	}

	if (asked ? method !== 'DELETE' : path !== PICTURES || !['GET', 'POST'].includes(method))
		return undefined;
	if (!who) return refuse(say('Sign in first.'), 401);
	// Nothing frees what a guest leaves behind.
	if (who.guest) return refuse(say('Sign in to send pictures, or use an address.'), 403);
	const db = await database(env);
	if (asked) {
		if (await removed(db, env.PICTURES, who.id, asked[1])) return json({});
		return refuse(say('There is no such picture.'), 404);
	}
	if (method === 'GET') return json(await listed(db, who.id));

	const tooBig = () => refuse(say('That picture is too big.'), 413);
	if (Number(request.headers.get('content-length') ?? Infinity) > BIGGEST) return tooBig();
	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.length > BIGGEST) return tooBig();
	const kind = kindOf(bytes);
	if (!kind) return refuse(say('That is not a picture.'), 415);
	const name = `${await hash(bytes)}.${kind}`;
	if (!(await counted(db, who.id, name, bytes.length)))
		return refuse(say('Your pictures are full. Remove some in the lobby.'), 413);
	// After the count: a picture whose storing failed is stored when it is sent again.
	await settle(env.PICTURES, name, counting(db, who.id, name), true, bytes);
	return Response.json({ address: `${PICTURES}/${name}` });
};
