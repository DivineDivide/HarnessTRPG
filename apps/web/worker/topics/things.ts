import { fieldOf } from '../fields';
import { READY } from '../kinds/table';
import { cleanName, TableError } from '../limits';
import { roomClock } from '../play';
import { link, say, type Said } from '../say';
import { sign } from '../sheet';
import type { Result, Table } from '../table';
import { KINDS, type Kind, type Viewer } from '../tree';
import { NEW_THING } from '../protocol';

const A: Record<Kind, Said> = {
	room: say('a room'),
	scene: say('a scene'),
	character: say('a character'),
	move: say('a Move'),
	backpack: say('a backpack'),
	item: say('an item'),
	note: say('a note')
};

export const things = {
	/**
	 * Without a name it is a new one of its kind, and its page asks for one. Until then it is
	 * `called` so in the language of whoever made it.
	 */
	add(
		table: Table,
		v: Viewer,
		m: { parent: string; kind: Kind; name?: string; called?: string }
	): Result {
		const parent = table.edited(v, m.parent);
		if (!KINDS.includes(m.kind) || m.kind === 'room')
			throw new TableError(say('There is no such kind of thing.'));
		const named = m.name !== undefined;
		const t = table.tree.add(
			m.kind,
			cleanName(named ? m.name : (m.called ?? NEW_THING[m.kind])),
			parent
		);
		if (t.kind === 'character')
			fieldOf(t, 'Statuses')!.columns = READY.Statuses(roomClock(table, v, t), (x) => sign(v, x));
		const what = named ? link(t) : { ...A[t.kind], id: t.id };
		const line = say('adds {what} to {where}', { what, where: link(parent) });
		return {
			reply: { t: 'made', id: t.id, ...(named && { named }) },
			log: table.tell(v, (r) => (table.tree.sees(r, t) ? line : undefined))
		};
	},

	move(table: Table, v: Viewer, m: { id: string; to: string; x?: number; y?: number }): Result {
		const { tree } = table;
		const t = table.seen(v, m.id);
		const to = table.seen(v, m.to);
		if (!tree.takes(v, t))
			throw new TableError(say("{thing} isn't yours to move.", { thing: t.name }));
		const shut = tree.edits(v, t) ? undefined : tree.closedInside(v, t);
		if (shut)
			throw new TableError(
				say('{thing} is closed, so only the GM can hand it over.', { thing: shut.name })
			);
		const from = tree.get(t.parent!);
		// Seeing a thing doesn't mean seeing its holder: a player's own character may stand in a
		// hidden scene, and its name must not reach the log.
		const saw = table.readers((r) => tree.sees(r, t) && tree.sees(r, from));
		tree.move(t, to, m.x === undefined || m.y === undefined ? undefined : { x: m.x, y: m.y });
		if (from.id === to.id) return {};
		const names = { thing: link(t), from: link(from), to: link(to) };
		return {
			log: table.tell(v, (r) => {
				const sees = tree.sees(r, t) && tree.sees(r, to);
				if (sees && saw.has(r.id)) return say('moves {thing} from {from} to {to}', names);
				if (sees) return say('puts {thing} in {to}', { thing: link(t), to: link(to) });
				return saw.has(r.id) ? say('takes {thing}', { thing: link(t) }) : undefined;
			})
		};
	},

	copy(table: Table, v: Viewer, m: { id: string }): Result {
		const from = table.edited(v, m.id);
		if (from.parent) table.edited(v, from.parent);
		const t = table.tree.copy(from);
		const line = say('copies {thing}', { thing: link(t) });
		return {
			reply: { t: 'made', id: t.id },
			log: table.tell(v, (r) => (table.tree.sees(r, t) ? line : undefined))
		};
	},

	remove(table: Table, v: Viewer, m: { id: string }): Result {
		const t = table.edited(v, m.id);
		const line = say('removes {thing}', { thing: link(t) });
		const log = table.tell(v, (r) => (table.tree.sees(r, t) ? line : undefined));
		table.tree.remove(t);
		return { log };
	},

	rename(table: Table, v: Viewer, m: { id: string; name: string }): Result {
		const was = table.edited(v, m.id);
		const name = cleanName(m.name);
		if (was.name === name) return {};
		const t = table.tree.edit(was);
		t.name = name;
		const line = say('{was} is now {now}', { was: was.name, now: link(t) });
		return { log: table.tell(v, (r) => (table.tree.sees(r, t) ? line : undefined)) };
	}
};
