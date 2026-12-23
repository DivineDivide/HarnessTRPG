// What one person is sent of a room. Whatever they may not see is left out here, so it never
// leaves the room.
import { fieldOf, SETTINGS, valueOf, type Field } from './fields';
import type { View, ViewField, ViewThing } from './protocol';
import type { Table } from './table';
import { spanOf, type Thing, type Viewer } from './tree';

/** A picture loads in every player's browser, so it may not reach into their own network. */
const PICTURE = /^(https:\/\/|\/(?!\/))/;

/** How a field works is for whoever may change it: a rule can name what a player may not see. */
const SECRET = [
	'formula',
	'showIf',
	'rules',
	'from'
] as const satisfies readonly (typeof SETTINGS)[number][];

export function viewOf(table: Table, v: Viewer): View {
	const { tree, about } = table;
	const group = tree.group(v);
	return {
		me: v,
		owner: about.owner,
		people: about.people,
		room: tree.rootId,
		dice: about.dice,
		discord: about.discord,
		things: tree
			.all()
			.filter((t) => tree.sees(v, t))
			.map((t) => ({ ...thingView(table, v, t), ...(t.id === group?.id && { group: true }) }))
	};
}

function thingView({ tree }: Table, v: Viewer, t: Thing): ViewThing {
	const holder = t.parent ? tree.get(t.parent) : undefined;
	const inView = holder && tree.opens(v, holder);
	const inside = tree.opens(v, t);
	const edit = tree.edits(v, t);
	const size = inView && t.x !== undefined ? spanOf(t) : 1;
	const image = fieldOf(t, 'Picture');
	const picture = image?.kind === 'image' ? String(valueOf(image)) : '';
	return {
		id: t.id,
		kind: t.kind,
		name: t.name,
		parent: holder && (inView ? holder.id : tree.rootId),
		...(inView && { x: t.x, y: t.y }),
		...(size > 1 && { size }),
		...(tree.leads(v, t) && { go: true }),
		...(v.gm && t.lead && { lead: t.lead }),
		owner: tree.ownerOf(t),
		picture: PICTURE.test(picture) ? picture : undefined,
		inside,
		fields: inside ? t.fields.map((f) => fieldView(f, edit)) : [],
		...(inside && t.tabs && { tabs: t.tabs }),
		edit,
		take: tree.takes(v, t),
		use: tree.uses(v, t),
		...(edit && t.parent && { ownerSet: !!t.owner, seen: t.seen ?? 'all', open: tree.openTo(t) })
	};
}

function fieldView(f: Field, edit: boolean): ViewField {
	const more = f.kind === 'choice' && f.choices ? { options: f.choices } : undefined;
	if (!more && (edit || !SECRET.some((key) => key in f))) return f;
	const shown: Record<string, unknown> = { ...f, ...more };
	if (!edit) for (const key of SECRET) delete shown[key];
	return shown as unknown as ViewField;
}
