// What one person is sent of a room. Whatever they may not see is left out here, so it never
// leaves the room.
import { showable } from 'engine/address';
import { isErr, show } from 'engine/formula';
import { fieldOf, holdsFit, SETTINGS, valueOf, type Field } from './fields';
import { HIDDEN, WHY } from './formulas';
import { treeView } from './kinds/tree';
import { rulesView } from './play';
import type { View, ViewField, ViewThing } from './protocol';
import { optionsOf, tableView } from './rows';
import { signed } from './sheet';
import type { Table } from './table';
import { diceOf } from './topics/dice';
import type { Thing, Viewer } from './tree';

/** How a field works is for whoever may change it: a rule can name what a player may not see. */
const SECRET = [
	'formula',
	'showIf',
	'rules',
	'from',
	'parents'
] as const satisfies readonly (typeof SETTINGS)[number][];

export function viewOf(table: Table, v: Viewer): View {
	const { tree, about } = table;
	const group = tree.group(v);
	const marked = table.marked(v);
	return {
		me: v,
		owner: about.owner,
		people: about.people,
		room: tree.rootId,
		dice: about.dice,
		discord: about.discord,
		...(v.gm && about.templates && { templates: about.templates }),
		things: tree
			.all()
			.filter((t) => tree.sees(v, t))
			.map((t) => ({
				...thingView(table, v, t),
				...(t.id === group?.id && { group: true }),
				...(marked.has(t.id) && { marked: true })
			}))
	};
}

function thingView(table: Table, v: Viewer, t: Thing): ViewThing {
	const { tree } = table;
	const holder = t.parent ? tree.get(t.parent) : undefined;
	const inView = holder && tree.opens(v, holder);
	const inside = tree.opens(v, t);
	const edit = tree.edits(v, t);
	const size = inView && t.x !== undefined ? table.answers.span(t) : 1;
	const image = fieldOf(t, 'Picture');
	const drawn = image?.kind === 'image' && (!image.showIf || table.answers.on(t, image) === true);
	const picture = drawn ? String(valueOf(image)) : '';
	return {
		id: t.id,
		kind: t.kind,
		name: t.name,
		parent: holder && (inView ? holder.id : tree.rootId),
		...(inView && { x: t.x, y: t.y, spot: t.spot }),
		...(size > 1 && { size }),
		...(tree.leads(v, t) && { go: true }),
		...(v.gm && t.lead && { lead: t.lead }),
		owner: tree.ownerOf(t),
		picture: showable(picture) ? picture : undefined,
		inside,
		fields: inside ? t.fields.flatMap((f) => fieldView(table, v, t, f, edit)) : [],
		...(inside && t.tabs && { tabs: t.tabs }),
		edit,
		take: tree.takes(v, t),
		use: tree.uses(v, t),
		...(tree.uses(v, t) && { does: table.buttons.does(v, t, !!diceOf(table, t)) }),
		...(edit && table.buttons.inRows(v, t)),
		...(edit && t.parent && { ownerSet: !!t.owner, seen: t.seen ?? 'all', open: tree.openTo(t) })
	};
}

/** A field of another thing, as `id!field`, wherever a setting names one. */
const ELSEWHERE = /@?\{?\b([0-9a-z]{10})!([\w-]+)\}?/g;

/** Without how it works. */
const bare = <T extends object>(o: T): T =>
	Object.fromEntries(
		Object.entries(o).filter(([k]) => !(SECRET as readonly string[]).includes(k))
	) as T;

/** The field as this person is sent it; none when it is hidden from them. */
function fieldView(table: Table, v: Viewer, t: Thing, f: Field, edit: boolean): ViewField[] {
	// What it held as another kind is on nobody's screen, so it is not sent either.
	if (!holdsFit(f.kind, f.value)) f = { ...f, value: valueOf(f) } as Field;
	const { kind, choices, formula, showIf, columns } = f;
	const settings = kind === 'table' || kind === 'tree' || columns || SECRET.some((key) => key in f);
	const drawn = kind === 'choice' && (f.from || formula);
	const options = kind === 'choice' && choices && !drawn ? { options: choices } : undefined;
	if (!settings) return [options ? { ...f, ...options } : f];

	const on = !showIf || table.answers.on(t, f);
	if (on !== true && !edit) return [];
	const known = <O>(o: O): O =>
		JSON.parse(
			JSON.stringify(o).replace(ELSEWHERE, (all, id, field) =>
				v.gm || table.answers.reads(v, t, id, field) ? all : HIDDEN
			)
		);
	const { columns: _, ...rest } = bare(f);
	const shown: Record<string, unknown> = { ...rest, ...options };
	if (drawn && edit) shown.options = optionsOf(table.answers, t, f);
	if (kind === 'formula' || (drawn && !f.from && edit)) {
		const answer = table.answers.of(t, f);
		if (kind === 'formula') shown.value = show(answer);
		if (isErr(answer)) shown.why = WHY[answer.err];
	}
	if (edit) {
		const { from, rules } = f;
		Object.assign(shown, known({ from: from && signed(from).text }));
		if (rules) shown.rules = rulesView(table, v, t, rules);
		if (formula) shown.formula = table.answers.text(v, t, formula);
		if (showIf) shown.showIf = table.answers.text(v, t, showIf);
		if (on !== true) shown.off = true;
		if (isErr(on)) shown.offWhy = WHY[on.err];
	}
	if (kind === 'table') Object.assign(shown, tableView(table, v, t, f, edit, known));
	if (kind === 'tree') Object.assign(shown, treeView(table.answers, v, t, f, edit));
	return [shown as unknown as ViewField];
}
