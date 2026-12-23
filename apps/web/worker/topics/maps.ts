import { TableError } from '../limits';
import { say } from '../say';
import type { Result, Table } from '../table';
import type { Thing, Viewer, Who } from '../tree';
import { names } from './access';
import { things } from './things';

function scene(table: Table, v: Viewer, id: string): Thing {
	const t = table.seen(v, id);
	if (t.kind !== 'scene') throw new TableError(say('{thing} is no scene.', { thing: t.name }));
	return t;
}

export const maps = {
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
		const line = say('takes {thing} off the map', { thing: t.name });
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
		tree.visit(t);
		const line = say('leads the group to {place}', { place: t.name });
		return {
			reply: { t: 'show', id: t.id },
			show: t.id,
			within: true,
			log: table.tell(v, (r) => (tree.opens(r, t) ? line : undefined))
		};
	},

	/** Who besides the GM may move the group to a scene and to those inside it. */
	lead(table: Table, v: Viewer, m: { id: string; who: Who }): Result {
		table.gmOnly(v);
		const t = table.tree.edit(scene(table, v, m.id));
		t.lead = table.named(m.who, v);
		const who = names(table, t.lead, say('the GM only'));
		const line = say('In {place}, the group is led by {who}', { place: t.name, who });
		return { log: table.tell(v, (r) => (table.tree.opens(r, t) ? line : undefined)) };
	}
};
