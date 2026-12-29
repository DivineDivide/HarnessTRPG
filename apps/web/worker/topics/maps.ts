import { EVENTS } from '../given';
import { TableError } from '../limits';
import { joined, play, type News, type Played } from '../play';
import { link, say, type Words } from '../say';
import type { Result, Table } from '../table';
import type { Thing, Viewer, Who } from '../tree';
import { names } from './access';
import { things } from './things';

function scene(table: Table, v: Viewer, id: string): Thing {
	const t = table.seen(v, id);
	if (t.kind !== 'scene') throw new TableError(say('{thing} is no scene.', { thing: t.name }));
	return t;
}

/**
 * Plays the rules that hear of something on a scene. One that fails, and that its presser knows
 * of, takes back what set it off.
 */
function sets(
	table: Table,
	v: Viewer,
	on: Thing,
	field: string,
	about: News,
	also: string[] = []
): Played {
	const did = play(table, v, { press: { character: on.id, field, also } }, { about });
	if (did.failed) throw new TableError(did.line(v)!);
	return did;
}

/** What someone did, then what its rules did, each for those who may know of it. */
const and = (line: Words | undefined, did: Words | undefined) =>
	line && did ? joined([line, did]) : (line ?? did);

export const maps = {
	/** Marks a thing on its scene's map, in place of what was marked there, or takes its mark off. */
	mark(table: Table, v: Viewer, m: { id: string; on: boolean }): Result {
		const { tree } = table;
		const t = table.seen(v, m.id);
		if (!tree.onMap(v, t)) throw new TableError(say('{thing} is on no map.', { thing: t.name }));
		const on = m.on === true;
		const had = table.readers((r) => table.marked(r).has(t.id));
		if (had.has(v.id) === on) return {};
		const sees = table.readers((r) => tree.onMap(r, t));
		// One that someone sees and this isn't shown to keeps its mark for them.
		const over = (x: Thing) =>
			tree.onMap(v, x) && [...table.readers((r) => tree.onMap(r, x))].every((r) => sees.has(r));
		tree.mark(t, on, over);
		const scene = tree.get(t.parent!);
		const news = (r: Viewer) => tree.onMap(r, t) && had.has(r.id) !== on;
		const about = { may: news, near: news };
		const did = on ? sets(table, v, scene, EVENTS.mark, about) : undefined;
		const called = { thing: link(t) };
		const line = on ? say('marks {thing}', called) : say('takes the mark off {thing}', called);
		return {
			pressed: true,
			log: table.tell(v, (r) => and(news(r) ? line : undefined, did?.line(r)))
		};
	},

	/** Keeps a thing in a scene, off its map. */
	offMap(table: Table, v: Viewer, m: { id: string; to: string }): Result {
		const { tree } = table;
		const to = scene(table, v, m.to);
		const was = table.seen(v, m.id);
		// Checks who may, and tells of a thing that comes from elsewhere.
		const moved = things.move(table, v, m);
		const t = tree.edit(was);
		tree.offMap(t);
		if (was.parent !== to.id || was.x === undefined) return moved;
		const line = say('takes {thing} off the map', { thing: link(t) });
		return {
			log: table.tell(v, (r) => (tree.sees(r, t) && tree.opens(r, to) ? line : undefined))
		};
	},

	/** Moves the group to a scene, and opens it for everyone who may look inside. */
	go(table: Table, v: Viewer, m: { id: string }): Result {
		const { tree } = table;
		const t = scene(table, v, m.id);
		if (!tree.leads(v, t))
			throw new TableError(say("The group isn't yours to move to {place}.", { place: t.name }));
		// To those who don't know that it was elsewhere it has been here all along.
		const here = table.readers((r) => tree.group(r)?.id === t.id);
		tree.visit(t, (s) => !table.readers((r) => !r.gm && tree.opens(r, s)).size);
		const opens = (r: Viewer) => tree.opens(r, t);
		const near = (r: Viewer) => !here.has(r.id);
		const around = [t, ...tree.holders(t)].map((s) => `${s.id}!${EVENTS.within}`);
		const about = { may: (r: Viewer) => opens(r) && near(r), near };
		const did = here.has(v.id) ? undefined : sets(table, v, t, EVENTS.go, about, around);
		const line = say('leads the group to {place}', { place: link(t) });
		return {
			reply: { t: 'show', id: t.id },
			show: t.id,
			within: true,
			pressed: true,
			// It would tell of where the group was, could they take it back.
			...(here.has(v.id) && { unseen: true }),
			log: table.tell(v, (r) => and(opens(r) ? line : undefined, did?.line(r)))
		};
	},

	/** Who besides the GM may move the group to a scene and to those inside it. */
	lead(table: Table, v: Viewer, m: { id: string; who: Who }): Result {
		table.gmOnly(v);
		const t = table.tree.edit(scene(table, v, m.id));
		t.lead = table.named(m.who, v);
		const who = names(table, t.lead, say('the GM only'));
		const line = say('In {place}, the group is led by {who}', { place: link(t), who });
		return { log: table.tell(v, (r) => (table.tree.opens(r, t) ? line : undefined)) };
	}
};
