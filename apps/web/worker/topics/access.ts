import type { Fixed } from '../fields';
import { TableError } from '../limits';
import { link, say, type Words } from '../say';
import type { Result, Table } from '../table';
import { GM, type Thing, type Viewer, type Who } from '../tree';

export function names(table: Table, who: Fixed<Who>, nobody: Words): Words {
	if (who === 'all') return say('everyone');
	return who.length ? who.map((p) => table.nameOf(p)).join(', ') : nobody;
}

function owned(table: Table, v: Viewer, id: string): Thing {
	const t = table.edited(v, id);
	if (!t.parent) throw new TableError(say('Everyone here sees the room.'));
	return t;
}

export const access = {
	/** Null leaves it to its holder's owner. */
	owner(table: Table, v: Viewer, m: { id: string; owner: string | null }): Result {
		const { tree } = table;
		const was = table.edited(v, m.id);
		if (!was.parent) throw new TableError(say('The room is the GM’s.'));
		if (m.owner === GM) table.gmOnly(v);
		else if (m.owner !== null && !table.about.people.some((p) => p.id === m.owner))
			throw new TableError(say('That names someone who is not here.'));
		const t = tree.edit(was);
		if (m.owner === null) delete t.owner;
		else t.owner = table.viewer(m.owner).gm ? GM : m.owner;
		const owner = tree.ownerOf(t);
		const whose = !owner ? say('nobody') : owner === GM ? say('the GM') : table.nameOf(owner);
		const line = say('{thing} now belongs to {who}', { thing: link(t), who: whose });
		return { log: table.tell(v, (r) => (tree.sees(r, t) ? line : undefined)) };
	},

	seen(table: Table, v: Viewer, m: { id: string; who: Who }): Result {
		const { tree } = table;
		const was = owned(table, v, m.id);
		const saw = table.readers((r) => tree.sees(r, was));
		const who = table.named(m.who, v);
		const t = tree.edit(was);
		if (who === 'all') delete t.seen;
		else t.seen = who;
		const line = say('{thing} is seen by {who}', {
			thing: link(t),
			who: names(table, who, say('the GM only'))
		});
		return {
			log: table.tell(v, (r) => {
				if (r.gm || r.id === v.id) return line;
				return tree.sees(r, t) && !saw.has(r.id)
					? say('shows {thing}', { thing: link(t) })
					: undefined;
			})
		};
	},

	open(table: Table, v: Viewer, m: { id: string; who: Who }): Result {
		const { tree } = table;
		const was = owned(table, v, m.id);
		const opened = table.readers((r) => tree.opens(r, was));
		const who = table.named(m.who, v);
		const t = tree.edit(was);
		t.open = who;
		const line = say('{thing} is opened by {who}', {
			thing: link(t),
			who: names(table, who, say('its owner only'))
		});
		return {
			log: table.tell(v, (r) => {
				if (r.gm || r.id === v.id) return line;
				return tree.opens(r, t) && !opened.has(r.id)
					? say('opens {thing}', { thing: link(t) })
					: undefined;
			})
		};
	},

	/** Opens a thing's window for everyone who may see it. */
	show(table: Table, v: Viewer, m: { id: string }): Result {
		table.gmOnly(v);
		const t = table.seen(v, m.id);
		if (!table.about.people.some((p) => p.id !== v.id && table.sees(p.id, t.id)))
			throw new TableError(
				say('Nobody else sees {thing} yet: change "Seen by" first.', { thing: t.name })
			);
		const line = say('shows {thing}', { thing: link(t) });
		return { show: t.id, log: table.tell(v, (r) => (table.tree.sees(r, t) ? line : undefined)) };
	}
};
