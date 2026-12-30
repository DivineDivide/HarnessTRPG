// What Claude can do in a room. Each tool says things as people do and sends the room's own
// messages, so a change is refused here exactly as it would be on the page.
import { defaultSize, GAP, hits, type Box } from 'engine/layout';
import { CAPS } from '../../web/worker/caps';
import { engineKind, FIELD_KINDS, type FieldKind } from '../../web/worker/fields';
import type { ClientMessage, RoomView, ViewField, ViewThing } from '../../web/worker/protocol';
import { read } from '../../web/worker/say';
import { Refused, type Bridge, type Edit } from './bridge';
import * as find from './find';
import { hung, hungNow, moves, OFF, type Hung } from './hang';
import { load } from './load';
import { picture } from './picture';
import { DOT, fieldText, overview, thingText, troubles } from './show';

type Args = Record<string, unknown>;
type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };
export interface Said {
	[more: string]: unknown;
	content: Content[];
	isError?: boolean;
}

const LONGEST = 60_000;
const KINDS = ['scene', 'character', 'move', 'backpack', 'item', 'note'] as const;
const COLUMN_KINDS = [
	'text',
	'number',
	'resource',
	'track',
	'choice',
	'tags',
	'image',
	'formula',
	'button'
];

const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const bool = (description: string) => ({ type: 'boolean', description });
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
const list = (items: Json, description: string) => ({ type: 'array', items, description });
const obj = (properties: Record<string, Json>, required: string[] = []) => ({
	type: 'object' as const,
	properties,
	required,
	additionalProperties: false
});
const oneOf = (all: readonly string[], description: string) => ({
	type: 'string',
	enum: [...all],
	description
});
const THING = str('A thing by its name, or by its path when two share it: Bram/Backpack/Rope');
const VALUE = {
	description:
		'In its kind’s shape: number 7; resource {cur, max}, or a number for cur alone; track a list of true and false, or how many are ticked; text Markdown; choice one it offers, or ""; tags a list; image SVG markup, a web address, or ""'
};
const SHOW_IF = str('It shows only while this formula is true, such as =Class<>"". "" for always');

export const TOOLS = [
	{
		name: 'join',
		description:
			'Joins a room by the link its person made there, under "Your agent". Says what is in the room. Leaves the room joined before.',
		inputSchema: obj({ link: str('The whole link, with what follows its #') }, ['link'])
	},
	{
		name: 'read',
		description:
			'With nothing, the room at a glance and what happened lately. With a thing, every field on it and what it holds. With a field too, that field whole: long text and every row. A picture field, or a table’s picture with row and column, gives the picture itself. Shows the draft’s changes as if they were made.',
		inputSchema: obj({
			thing: THING,
			field: str('A field of it, by its label'),
			row: str('A row’s number or name, for a picture in a table'),
			column: str('A column’s name, for a picture in a table')
		})
	},
	{
		name: 'edit_things',
		description:
			'Adds, copies, moves, renames and removes things, in this order as listed. A thing starts with its kind’s usual fields, and fields sets those or adds more by label. The GM can keep a character’s shape as a template and start others from it.',
		inputSchema: obj(
			{
				changes: list(
					obj(
						{
							do: oneOf(
								['add', 'copy', 'move', 'rename', 'remove', 'save_template', 'remove_template'],
								'What to do'
							),
							thing: str('The thing to copy, move, rename, remove or keep the shape of'),
							kind: oneOf(KINDS, 'For add'),
							name: str('Its new name, for add, copy, rename and save_template'),
							in: str('What holds it, for add, copy and move: a thing, or "room"'),
							across: num('For a thing in a scene: its square, counted from 1 at the left'),
							down: num('Its square, counted from 1 at the top'),
							off_map: bool('In its scene, but off its map'),
							template: str('For add and remove_template: a template by name'),
							fields: {
								type: 'object',
								description: 'For add: values by label, such as {"HP": {"cur": 8, "max": 8}}'
							}
						},
						['do']
					),
					'What to change, in order'
				)
			},
			['changes']
		)
	},
	{
		name: 'edit_fields',
		description:
			'Adds, changes and removes fields on one thing. Name a new field and give its kind with add; for one that is there, give only what changes. A table’s columns and rows are for edit_table, rules for set_rules, places for arrange. A tree draws a table’s rows, each below another. You can hang them, but not pick one: people do that in the room.',
		inputSchema: obj(
			{
				thing: THING,
				fields: list(
					obj(
						{
							field: str('Its label'),
							add: oneOf(FIELD_KINDS, 'Adds it, with this kind'),
							rename: str('Its new label'),
							kind: oneOf(
								FIELD_KINDS,
								'Turns it into another kind; a value that no longer fits reads as blank'
							),
							value: VALUE,
							formula: str(
								'For a formula, what it is worked out from; for a choice, a list to offer. Begins with ='
							),
							show_if: SHOW_IF,
							choices: list({ type: 'string' }, 'What a choice offers'),
							from: str(
								'For a choice: the table whose rows it offers instead; for a tree: the table whose rows it draws. As Thing!Table; "" for none'
							),
							hang: list(
								obj(
									{
										row: str('A row of its table, by number or name'),
										below: str(`The row it hangs from, "" for a root, or "${OFF}" for off the tree`)
									},
									['row', 'below']
								),
								'For a tree: where its rows hang, in any order. What is left out stays where it is'
							),
							boxes: num('How many boxes a track has'),
							bar: bool('Whether a resource shows as a bar'),
							remove: bool('Takes it away, with its value')
						},
						['field']
					),
					'The fields to change, in order'
				)
			},
			['thing', 'fields']
		)
	},
	{
		name: 'edit_table',
		description:
			'Changes one table: first the table, then its columns, then its rows. Rows are numbered as read shows them, before this call. A row taken from the table’s source follows it, and its shared cells change only there.',
		inputSchema: obj(
			{
				thing: THING,
				table: str('The table, by its label'),
				ready: oneOf(['Statuses'], 'Gives a table without rows the columns to keep statuses in'),
				from: str('The table its rows are taken from, as Thing!Table; "" for none'),
				cards: bool('Shows each row as a card'),
				pages: bool('Flips pages instead of scrolling'),
				columns: list(
					obj(
						{
							column: str('Its name'),
							add: oneOf(COLUMN_KINDS, 'Adds it, with this kind'),
							rename: str('Its new name'),
							kind: oneOf(COLUMN_KINDS, 'Turns it into another kind'),
							formula: str('For a formula: worked out in each row, whose cells it reads by name'),
							show_if: SHOW_IF,
							choices: list({ type: 'string' }, 'What a choice offers'),
							from: str('For a choice: the table whose rows it offers, as Thing!Table'),
							boxes: num('How many boxes a track has in each row'),
							to: num('Its place among the columns, from 1'),
							card: obj(
								{
									x: num('Dots from the card’s left'),
									y: num('Dots from its top'),
									w: num('Dots wide'),
									h: num('Dots high'),
									hide_label: bool('Its name is not shown on the card'),
									off: bool('Not on the card')
								},
								[]
							),
							remove: bool('Takes it away, with its cells')
						},
						['column']
					),
					'The columns to change, in order'
				),
				rows: list(
					obj({
						row: str('A row’s number or name; leave it out for a new row'),
						take: str('For a new row: the row of the source to take, by name'),
						cells: {
							type: 'object',
							description: 'Values by column name; null empties a cell'
						},
						to: num('Its place among the rows, from 1'),
						unfollow: bool('Keeps its cells and stops following its source'),
						remove: bool('Takes it away')
					}),
					'The rows to add or change, in order'
				)
			},
			['thing', 'table']
		)
	},
	{
		name: 'load',
		description:
			'Puts a .csv or .json file from the person’s campaign folder into a table, up to 1,000 rows at once. Give the file’s name and leave its rows to this tool. A row is known by the file’s first column: one of that name is changed where it differs, and another is added. For the columns it has, the file wins; what it leaves out stays. A column the table lacks is added. For a GM it stops if players could read the table.',
		inputSchema: obj(
			{
				file: str('The file, best by its whole path'),
				thing: THING,
				table: str('The table on it, by its label'),
				players_may_see: bool(
					'Loads it although players can read the table: only when the person says that they may'
				)
			},
			['file', 'thing', 'table']
		)
	},
	{
		name: 'set_rules',
		description:
			'Sets all the rules on one field, or on one column of a table, whose rules run in every row and read its cells by column name. A rule stands on what it changes. An empty list takes them away.',
		inputSchema: obj(
			{
				thing: THING,
				field: str('The field, by its label'),
				column: str('A column, when the field is a table'),
				rules: list(
					obj(
						{
							when: {
								...obj({
									clock: str('It goes to its next reading: Turn, or Thing!Turn'),
									press: str('A Move by name, or a button: Table[Column], Thing!Table[Column]'),
									marked: str('A token is marked in this scene'),
									arrives: str('The group arrives in this scene'),
									arrives_within: str('The group arrives in it or in any scene inside it')
								}),
								description: 'The one thing it hears'
							},
							if: str('A condition, such as HP.cur > 0'),
							then: list({ type: 'string' }, 'Lines, such as HP -= 1d6 or Statuses += "Poison"')
						},
						['when', 'then']
					),
					'All the rules it is to have'
				)
			},
			['thing', 'field', 'rules']
		)
	},
	{
		name: 'arrange',
		description:
			'Lays out a thing’s sheet: first its tabs, then where fields and held things stand on it. Measured in dots, 16px apart; the smallest box is 3x3 and halves are fine. A sheet nobody has arranged is one column until its first place is set, which then keeps the rest where it was.',
		inputSchema: obj(
			{
				thing: THING,
				tabs: list(
					obj(
						{
							tab: str('Its name'),
							add: bool('Adds it'),
							rename: str('Its new name'),
							to: num('Its place among the tabs, from 1'),
							remove: bool('Takes it away; it must be empty')
						},
						['tab']
					),
					'The tabs to change, in order'
				),
				place: list(
					obj(
						{
							what: str('A field’s label, or the name of a thing held here'),
							tab: str('The tab it stands on'),
							x: num('Dots from the left'),
							y: num('Dots from the top'),
							w: num('Dots wide'),
							h: num('Dots high'),
							layer: oneOf(['front', 'back'], 'Which lies on top where two overlap'),
							hide_label: bool('Its label is not shown'),
							off: bool('Takes a held thing off the sheet; it stays held')
						},
						['what']
					),
					'What to place'
				),
				bind: list(
					list({ type: 'string' }, 'Labels and names bound with each other'),
					'What moves, copies and deletes as one when a person lays the sheet out'
				),
				unbind: list({ type: 'string' }, 'Labels and names to free from that')
			},
			['thing']
		)
	},
	{
		name: 'review',
		description: 'What the draft changes, one line for each change, numbered.',
		inputSchema: obj({})
	},
	{
		name: 'apply',
		description:
			'Ends the draft. For a GM it is in the room at once, as one step. For a player it waits until a GM agrees, and a new one takes the place of one still waiting; what came of it is told on a later call.',
		inputSchema: obj(
			{ asked: str('What the person asked for, in their own words: a GM reads it') },
			['asked']
		)
	},
	{
		name: 'undo',
		description:
			'Takes back what still waits for a GM; or else what was applied last, except what someone has changed since.',
		inputSchema: obj({})
	},
	{
		name: 'discard',
		description: 'Drops the draft, or only its changes from a number on, as review numbers them.',
		inputSchema: obj({ from: num('The first change to drop') })
	}
];

const need = (a: Args, key: string): string => {
	const v = a[key];
	if (typeof v !== 'string' || !v.trim()) throw new Refused(`It needs ${key}, as text.`);
	return v;
};
const opt = (a: Args, key: string): string | undefined => {
	const v = a[key];
	if (v === undefined || v === null) return undefined;
	if (typeof v !== 'string') throw new Refused(`${key} is text.`);
	return v;
};
const count = (a: Args, key: string): number | undefined => {
	const v = a[key];
	if (v === undefined || v === null) return undefined;
	if (typeof v !== 'number' || !Number.isFinite(v)) throw new Refused(`${key} is a number.`);
	return v;
};
const objects = (a: Args, key: string): Args[] => {
	const v = a[key] ?? [];
	if (!Array.isArray(v) || !v.every((x) => typeof x === 'object' && x && !Array.isArray(x)))
		throw new Refused(`${key} is a list of objects.`);
	return v as Args[];
};
const texts = (v: unknown, key: string): string[] => {
	if (!Array.isArray(v) || !v.every((x) => typeof x === 'string'))
		throw new Refused(`${key} is a list of texts.`);
	return v as string[];
};

/** A number as it is typed: written alone, -7 would take seven off. */
function typedNumber(to: unknown, now: number, label: string): string {
	const n = typeof to === 'string' && to.trim() ? Number(to) : to;
	if (typeof n !== 'number' || !Number.isFinite(n)) throw new Refused(`${label} takes a number.`);
	if (n >= 0) return String(n);
	return n - now >= 0 ? `+${n - now}` : String(n - now);
}

/** What to type into a field or cell of this kind for this value; `now` is what it holds. */
function typed(kind: string, value: unknown, now: unknown, label: string): string {
	const wrong = (takes: string) =>
		new Refused(`${label} is of the kind ${kind}: it takes ${takes}.`);
	if (kind === 'number') return typedNumber(value, typeof now === 'number' ? now : 0, label);
	if (kind === 'resource') {
		const { cur = 0, max = 0 } = (now ?? {}) as { cur?: number; max?: number };
		if (typeof value !== 'object' || !value) return typedNumber(value, cur, label);
		const to = { cur, max, ...value };
		if (![to.cur, to.max].every(Number.isFinite) || to.max < 0) throw wrong('{cur, max}');
		return `${to.cur}/${to.max}`;
	}
	if (kind === 'track') {
		const boxes = Array.isArray(now) ? now.length : 0;
		if (typeof value === 'number') return `${Math.max(0, value)}/${boxes}`;
		throw wrong('a list of true and false, or how many are ticked');
	}
	if (kind === 'tags')
		return Array.isArray(value) ? texts(value, label).join(', ') : String(value ?? '');
	if (kind === 'formula' || kind === 'button') throw wrong('no value');
	if (kind === 'clock') throw wrong('no value: people move it in play');
	if (kind === 'table') throw wrong('its rows from edit_table');
	if (kind === 'tree') throw wrong('no value: edit_fields hangs its rows, and people pick one');
	if (typeof value === 'object' && value) throw wrong('text');
	return String(value ?? '');
}

const isBoxes = (v: unknown): v is boolean[] =>
	Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'boolean');

/** What sets this value in a field that is there. */
function setValue(t: ViewThing, f: ViewField, value: unknown): ClientMessage[] {
	const on = { id: t.id, field: f.id };
	if (f.kind === 'track' && isBoxes(value)) {
		const now = (Array.isArray(f.value) ? f.value : []) as readonly boolean[];
		return [
			...(value.length === now.length
				? []
				: [{ t: 'boxes' as const, ...on, text: String(value.length) }]),
			...value.flatMap((x, box) =>
				x === (now[box] ?? false) ? [] : [{ t: 'tick' as const, ...on, box, on: x }]
			)
		];
	}
	return [{ t: 'field', ...on, text: typed(f.kind, value, f.value, f.label) }];
}

/** The thing as the draft has it by now. */
const again = (e: Edit, t: ViewThing) => e.view.things.find((x) => x.id === t.id)!;

const madeId = (reply: unknown) => (reply as { t?: string; id?: string } | null)?.id ?? '';

/** Does each in order, and says of a refusal which it was. */
async function each(a: Args, key: string, by: string, act: (c: Args) => Promise<void>) {
	for (const [i, c] of objects(a, key).entries()) {
		try {
			await act(c);
		} catch (e) {
			if (!(e instanceof Refused)) throw e;
			const name = typeof c[by] === 'string' ? ` (${c[by]})` : '';
			throw new Refused(`${key}, number ${i + 1}${name}: ${e.message}`);
		}
	}
}

async function editThings(e: Edit, a: Args): Promise<ViewThing[]> {
	const touched: ViewThing[] = [];
	await each(a, 'changes', 'do', async (c) => {
		const act = need(c, 'do');
		const at = c.in === undefined ? undefined : find.thing(e.view, need(c, 'in'));
		const template = (name: string) => {
			const x = e.view.templates?.find((x) => x.thing.name.toLowerCase() === name.toLowerCase());
			if (!x) throw new Refused(`There is no template ${name}.`);
			return x.id;
		};
		const square = () => {
			const [x, y] = [count(c, 'across'), count(c, 'down')];
			if ((x === undefined) !== (y === undefined))
				throw new Refused('A square is across and down.');
			return x === undefined ? {} : { x: x - 1, y: y! - 1 };
		};
		const put = (id: string, to: string): ClientMessage =>
			c.off_map ? { t: 'offMap', id, to } : { t: 'move', id, to, ...square() };
		const placed = !!c.off_map || c.across !== undefined || c.down !== undefined;
		let t: ViewThing;
		if (act === 'add') {
			const parent = (at ?? find.roomOf(e.view)).id;
			const from = opt(c, 'template');
			const name = need(c, 'name');
			const [made] = await e.send(
				from
					? { t: 'addFrom', parent, template: template(from), name }
					: { t: 'add', parent, kind: need(c, 'kind') as (typeof KINDS)[number], name }
			);
			const id = madeId(made);
			if (placed) await e.send(put(id, parent));
			t = e.view.things.find((x) => x.id === id)!;
			const fields = Object.entries((c.fields as Args) ?? {});
			await e.send(...fields.flatMap(([label, value]) => startField(t, label, value)));
		} else if (act === 'remove_template') {
			await e.send({ t: 'dropTemplate', template: template(need(c, 'template')) });
			return;
		} else {
			t = find.thing(e.view, need(c, 'thing'));
			const { id } = t;
			if (act === 'copy') {
				const [made] = await e.send({ t: 'copy', id });
				const copy = madeId(made);
				await e.send(
					...(c.name === undefined
						? []
						: [{ t: 'rename' as const, id: copy, name: need(c, 'name') }]),
					...(at || placed ? [put(copy, at?.id ?? t.parent!)] : [])
				);
				t = e.view.things.find((x) => x.id === copy)!;
			} else if (act === 'move') await e.send(put(id, at?.id ?? t.parent!));
			else if (act === 'rename') await e.send({ t: 'rename', id, name: need(c, 'name') });
			else if (act === 'save_template')
				await e.send({ t: 'keepTemplate', id, name: opt(c, 'name') ?? t.name });
			else if (act === 'remove') {
				await e.send({ t: 'remove', id });
				return;
			} else throw new Refused(`There is no way to ${act}.`);
		}
		touched.push(t);
	});
	return touched;
}

/** A value for a field a new thing starts with, or for one more. */
function startField(t: ViewThing, label: string, value: unknown): ClientMessage[] {
	const f = t.fields.find((x) => x.label.toLowerCase() === label.toLowerCase());
	if (f) return setValue(t, f, value);
	const kind: FieldKind =
		typeof value === 'number'
			? 'number'
			: isBoxes(value)
				? 'track'
				: Array.isArray(value)
					? 'tags'
					: typeof value === 'object' && value
						? 'resource'
						: String(value).startsWith('=')
							? 'formula'
							: 'text';
	return [addField(t, label, kind, value)];
}

function addField(t: ViewThing, label: string, kind: FieldKind, value: unknown): ClientMessage {
	const text =
		value === undefined || value === null
			? ''
			: kind === 'formula' || kind === 'clock'
				? String(value)
				: isBoxes(value)
					? `${value.lastIndexOf(true) < value.indexOf(false) || !value.includes(false) ? value.filter(Boolean).length : 0}/${value.length}`
					: typed(kind, value, undefined, label);
	return { t: 'addField', id: t.id, label, kind, text };
}

/** Where the list hangs the rows of a tree, which draws `from`, or else what it draws now. */
function planned(
	v: RoomView,
	label: string,
	f: ViewField | undefined,
	from: string | undefined,
	list: Args[]
): Hung {
	const now = f?.nodes && f.from;
	const table = find.drawnBy(v, from ?? now);
	if (!table)
		throw new Refused(
			`${label} draws no table whose rows could hang: name one with from, as Thing!Table.`
		);
	return hung(table, f && (from ?? now) === now ? hungNow(f) : {}, list);
}

async function hangRows(e: Edit, on: { id: string; field: string }, list: Args[]): Promise<void> {
	const now = () =>
		e.view.things.find((t) => t.id === on.id)!.fields.find((f) => f.id === on.field)!;
	const to = planned(e.view, now().label, now(), undefined, list);
	// A row that comes back on the tree brings what hung from it before, so this looks again.
	for (;;) {
		const next = moves(hungNow(now()), to);
		if (!next.length) return;
		await e.send(...next.map((m) => ({ t: 'hang' as const, ...on, ...m })));
	}
}

async function editFields(e: Edit, a: Args): Promise<ViewThing[]> {
	const t = find.thing(e.view, need(a, 'thing'));
	await each(a, 'fields', 'field', async (c) => {
		const label = need(c, 'field');
		const add = opt(c, 'add') as FieldKind | undefined;
		const formula = opt(c, 'formula');
		const kind = opt(c, 'kind') as FieldKind | undefined;
		const draws = opt(c, 'from');
		const from = draws === undefined ? undefined : source(e.view, t, draws);
		const was = add ? undefined : find.field(e.view, again(e, t), label);
		const becomes = kind ?? add ?? was!.kind;
		const hang = c.hang === undefined ? undefined : objects(c, 'hang');
		if (hang && becomes !== 'tree')
			throw new Refused(`hang is for a tree, and ${label} is of the kind ${becomes}.`);
		if (hang) planned(e.view, label, was, from, hang);
		if (add) {
			const boxes = add === 'track' && !isBoxes(c.value) ? (count(c, 'boxes') ?? 5) : 0;
			const start = boxes ? `${count(c, 'value') ?? 0}/${boxes}` : undefined;
			await e.send(
				start !== undefined
					? { t: 'addField', id: t.id, label, kind: add, text: start }
					: addField(t, label, add, add === 'formula' ? (formula ?? '') : c.value)
			);
			await standBelow(e, t, label);
		}
		const f = find.field(e.view, again(e, t), label);
		const on = { id: t.id, field: f.id };
		if (c.remove) {
			await e.send({ t: 'removeField', ...on });
			return;
		}
		if (kind) await e.send({ t: 'fieldKind', ...on, kind });
		const now = find.field(e.view, again(e, t), label);
		const choices = c.choices === undefined ? undefined : texts(c.choices, 'choices');
		const showIf = opt(c, 'show_if');
		const boxes = count(c, 'boxes');
		await e.send(
			...(choices ? [{ t: 'choices' as const, ...on, text: choices.join('\n') }] : []),
			...(from === undefined
				? []
				: [{ t: becomes === 'tree' ? ('treeFrom' as const) : ('drawFrom' as const), ...on, from }]),
			...(formula !== undefined && !(add === 'formula')
				? [{ t: 'formula' as const, ...on, part: 'formula' as const, text: formula }]
				: []),
			...(boxes !== undefined && !add ? [{ t: 'boxes' as const, ...on, text: String(boxes) }] : []),
			...(c.bar === undefined ? [] : [{ t: 'bar' as const, ...on, on: !!c.bar }]),
			...(c.value !== undefined && !add ? setValue(again(e, t), now, c.value) : []),
			...(add && isBoxes(c.value) ? setValue(again(e, t), now, c.value) : []),
			...(showIf === undefined
				? []
				: [{ t: 'formula' as const, ...on, part: 'showIf' as const, text: showIf }]),
			...(c.rename === undefined
				? []
				: [{ t: 'renameField' as const, ...on, text: need(c, 'rename') }])
		);
		if (hang) await hangRows(e, on, hang);
	});
	return [t];
}

/** On an arranged sheet a new field goes under everything on the first tab, or nobody would see it. */
async function standBelow(e: Edit, was: ViewThing, label: string): Promise<void> {
	const t = again(e, was);
	const tab = t.tabs?.[0];
	if (!tab) return;
	const f = find.field(e.view, t, label);
	if (f.box) return;
	const { w, h } = defaultSize(engineKind(f.kind));
	await e.send({
		t: 'place',
		id: t.id,
		at: [{ id: f.id, tab: tab.id, box: { ...under(e.view, t, tab.id), w, h } }]
	});
}

interface Standing {
	id: string;
	name: string;
	tab?: string;
	box?: Box;
	bind?: string;
	held?: true;
}

/** Everything that stands on a sheet, or could. */
const standing = (v: RoomView, t: ViewThing): Standing[] => [
	...t.fields.map((f) => ({ id: f.id, name: f.label, tab: f.tab, box: f.box, bind: f.bind })),
	...v.things
		.filter((x) => x.parent === t.id)
		.map((x) => ({ id: x.id, name: x.name, ...x.spot, held: true as const }))
];

function under(v: RoomView, t: ViewThing, tab: string): { x: number; y: number } {
	const boxes = standing(v, t).flatMap((x) => (x.tab === tab && x.box ? [x.box] : []));
	return {
		x: boxes.length ? Math.min(...boxes.map((b) => b.x)) : 0,
		y: boxes.length ? Math.max(...boxes.map((b) => b.y + b.h)) + GAP : 0
	};
}

/** What a source offers under just this name. */
async function offered(e: Edit, m: { id: string; field: string; column?: string }, name: string) {
	const reply = await e.peek({ t: 'offers', ...m, text: name });
	const rows = reply?.t === 'offers' ? reply.offers.rows : [];
	const found = rows.find((r) => r.name.toLowerCase() === name.trim().toLowerCase());
	if (found) return found.row;
	const near = rows.map((r) => r.name).slice(0, 20);
	throw new Refused(
		`The source has no row ${name}${near.length ? `. Near it: ${near.join(', ')}` : ''}.`
	);
}

/** The stored name of the table `Thing!Table`. */
function source(v: RoomView, on: ViewThing, name: string): string {
	if (!name.trim()) return '';
	const [t, label] = find.split(v, on, name);
	return `${t.id}!${find.table(v, t, label).id}`;
}

async function editTable(e: Edit, a: Args): Promise<ViewThing[]> {
	const t = find.thing(e.view, need(a, 'thing'));
	const label = need(a, 'table');
	const now = () => find.table(e.view, again(e, t), label);
	const on = { id: t.id, field: now().id };
	const rows = [...find.rowsOf(now())];
	const which = objects(a, 'rows').map((r) =>
		r.row === undefined || r.row === null ? undefined : find.row(now(), r.row)
	);
	const [ready, from] = [opt(a, 'ready'), opt(a, 'from')];
	await e.send(
		...(ready ? [{ t: 'readyTable' as const, ...on, ready }] : []),
		...(from === undefined
			? []
			: [{ t: 'drawFrom' as const, ...on, from: source(e.view, t, from) }]),
		...(a.cards === undefined ? [] : [{ t: 'cards' as const, ...on, on: !!a.cards }]),
		...(a.pages === undefined ? [] : [{ t: 'pages' as const, ...on, on: !!a.pages }])
	);
	const sized: ClientMessage[] = [];
	await each(a, 'columns', 'column', async (c) => {
		const name = need(c, 'column');
		type Kind = Extract<ClientMessage, { t: 'addColumn' }>['kind'];
		if (c.add) await e.send({ t: 'addColumn', ...on, name, kind: need(c, 'add') as Kind });
		const column = find.column(now(), name).id;
		const at = { ...on, column };
		if (c.remove) {
			await e.send({ t: 'removeColumn', ...at });
			return;
		}
		const [formula, showIf, source_] = [opt(c, 'formula'), opt(c, 'show_if'), opt(c, 'from')];
		const [boxes, to] = [count(c, 'boxes'), count(c, 'to')];
		const card = c.card as Args | undefined;
		// Kept by the rows, so it is set once they are all there.
		if (boxes !== undefined) sized.push({ t: 'columnBoxes', ...at, text: String(boxes) });
		await e.send(
			...(c.kind ? [{ t: 'columnKind' as const, ...at, kind: need(c, 'kind') as Kind }] : []),
			...(c.choices === undefined
				? []
				: [
						{
							t: 'columnChoices' as const,
							...at,
							text: texts(c.choices, 'choices').join('\n')
						}
					]),
			...(source_ === undefined
				? []
				: [{ t: 'drawFrom' as const, ...at, from: source(e.view, t, source_) }]),
			...(formula === undefined
				? []
				: [{ t: 'columnFormula' as const, ...at, part: 'formula' as const, text: formula }]),
			...(showIf === undefined
				? []
				: [{ t: 'columnFormula' as const, ...at, part: 'showIf' as const, text: showIf }]),
			...(card ? [{ t: 'cardPlace' as const, ...at, ...onCard(card) }] : []),
			...(to === undefined ? [] : [{ t: 'moveColumn' as const, ...at, to: to - 1 }]),
			...(c.rename === undefined
				? []
				: [{ t: 'renameColumn' as const, ...at, text: need(c, 'rename') }])
		);
	});
	const changes = objects(a, 'rows');
	// The new rows first, all at once, so that their ids are known to what fills them.
	const adding = changes.filter((_, i) => !which[i]);
	const taken = [];
	for (const r of adding)
		taken.push(r.take === undefined ? undefined : await offered(e, on, need(r, 'take')));
	await e.send(
		...taken.map((row) =>
			row ? { t: 'takeRow' as const, ...on, row } : { t: 'addRow' as const, ...on, text: '' }
		)
	);
	await e.send(...sized);
	const added = find.rowsOf(now()).filter((r) => !rows.some((x) => x.id === r.id));
	const cells: ClientMessage[] = [];
	const after: ClientMessage[] = [];
	for (const [i, r] of changes.entries()) {
		const row = (which[i] ?? added.shift())!;
		if (r.unfollow) cells.push({ t: 'unfollow', ...on, row: row.id });
		for (const [name, value] of Object.entries((r.cells as Args) ?? {})) {
			const c = find.column(now(), name);
			const at = { ...on, row: row.id, column: c.id };
			const held = find.rowsOf(now()).find((x) => x.id === row.id)?.cells[c.id];
			if (c.kind === 'choice' && c.from && value) {
				const { id, field, column } = at;
				const take = await offered(e, { id, field, column }, String(value));
				cells.push({ t: 'pickRow', ...at, take });
			} else if (c.kind === 'track' && isBoxes(value)) {
				const was = (Array.isArray(held) ? held : []) as readonly boolean[];
				value.forEach((x, box) => {
					if (x !== !!was[box]) cells.push({ t: 'tickCell', ...at, box, on: x });
				});
			} else {
				const text = value === null ? '' : typed(c.kind, value, held, c.name);
				cells.push({ t: 'cell', ...at, text });
			}
		}
		const to = count(r, 'to');
		if (r.remove) after.push({ t: 'removeRow', ...on, row: row.id });
		else if (to !== undefined) after.push({ t: 'moveRow', ...on, row: row.id, to: to - 1 });
	}
	await e.send(...cells, ...after);
	return [t];
}

const px = (a: Args): Partial<Box> =>
	Object.fromEntries(
		(['x', 'y', 'w', 'h'] as const).flatMap((k) => {
			const n = count(a, k);
			return n === undefined ? [] : [[k, n * DOT]];
		})
	);

const onCard = (card: Args) => ({
	box: card.off ? null : px(card),
	...(card.hide_label === undefined ? {} : { hideLabel: !!card.hide_label })
});

async function setRules(e: Edit, a: Args): Promise<ViewThing[]> {
	const t = find.thing(e.view, need(a, 'thing'));
	const f = find.field(e.view, t, need(a, 'field'));
	const name = opt(a, 'column');
	const c = name === undefined ? undefined : find.column(f, name);
	const on = { id: t.id, field: f.id, ...(c && { column: c.id }) };
	const rulesNow = () => {
		const now = again(e, t).fields.find((x) => x.id === f.id)!;
		return (c ? find.columnsOf(now).find((x) => x.id === c.id)! : now).rules ?? [];
	};
	const rules = objects(a, 'rules');
	const were = rulesNow();
	await e.send(
		...were.map((r) => ({ t: 'removeRule' as const, ...on, rule: r.id })),
		...rules.map((r) => ({
			t: 'addRule' as const,
			...on,
			when: find.cause(e.view, t, (r.when as Args) ?? {})
		}))
	);
	const added = rulesNow();
	await e.send(
		...rules.flatMap((r, i): ClientMessage[] => {
			const at = { t: 'ruleText' as const, ...on, rule: added[i].id };
			const cond = opt(r, 'if');
			return [
				...(cond ? [{ ...at, text: cond }] : []),
				...texts(r.then ?? [], 'then').map((text, line) => ({ ...at, line, text }))
			];
		})
	);
	return [t];
}

async function arrange(e: Edit, a: Args): Promise<ViewThing[]> {
	const t = find.thing(e.view, need(a, 'thing'));
	const { id } = t;
	const FIRST = { id: 'main', name: 'Main' };
	const tabs = () => again(e, t).tabs ?? [FIRST];
	const tab = (name: string) => {
		const found = tabs().find((x) => x.name.toLowerCase() === name.toLowerCase());
		if (found) return found.id;
		throw new Refused(
			`There is no tab ${name}. There are: ${tabs()
				.map((x) => x.name)
				.join(', ')}.`
		);
	};
	await each(a, 'tabs', 'tab', async (c) => {
		const name = need(c, 'tab');
		if (c.add) await e.send({ t: 'addTab', id, tab: crypto.randomUUID().slice(0, 8), name });
		const at = { id, tab: tab(name) };
		if (c.remove) {
			await e.send({ t: 'removeTab', ...at });
			return;
		}
		const to = count(c, 'to');
		await e.send(
			...(to === undefined ? [] : [{ t: 'moveTab' as const, ...at, to: to - 1 }]),
			...(c.rename === undefined
				? []
				: [{ t: 'renameTab' as const, ...at, name: need(c, 'rename') }])
		);
	});
	const what = (name: string) => {
		const all = standing(e.view, again(e, t));
		const found = all.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
		if (found) return found;
		throw new Refused(
			`Nothing on ${t.name} is called ${name}. There is: ${all.map((x) => x.name).join(', ')}.`
		);
	};
	const off: string[] = [];
	await each(a, 'place', 'what', async (c) => {
		const x = what(need(c, 'what'));
		if (c.off) {
			if (!x.held)
				throw new Refused(`${x.name} is a field: remove it with edit_fields, or move it.`);
			off.push(x.id);
			return;
		}
		const on = c.tab === undefined ? (x.tab ?? tabs()[0].id) : tab(need(c, 'tab'));
		const zs = standing(e.view, again(e, t)).flatMap((y) =>
			y.tab === on && y.box ? [y.box.z ?? 0] : []
		);
		const z = { front: Math.max(0, ...zs) + 1, back: Math.min(0, ...zs) - 1 };
		const layer = opt(c, 'layer') as keyof typeof z | undefined;
		// What has no place yet needs a whole one.
		const f = again(e, t).fields.find((y) => y.id === x.id);
		const size = defaultSize(f ? engineKind(f.kind) : 'choice');
		const start = x.box || !again(e, t).tabs ? {} : { ...under(e.view, again(e, t), on), ...size };
		const box = { ...start, ...(x.held && !x.box ? { x: 0, y: 0, ...size } : {}), ...px(c) };
		await e.send({
			t: 'place',
			id,
			at: [
				{
					id: x.id,
					...((c.tab !== undefined || !x.tab) && again(e, t).tabs && { tab: on }),
					...(x.held && !x.tab && { tab: on }),
					box: { ...box, ...(layer && { z: z[layer] }) },
					...(c.hide_label !== undefined && { hideLabel: !!c.hide_label })
				}
			]
		});
	});
	if (off.length) await e.send({ t: 'clear', id, ids: off });
	const bind = a.bind === undefined ? [] : (a.bind as unknown[]);
	for (const all of bind) {
		const together = crypto.randomUUID().slice(0, 8);
		const ids = texts(all, 'bind').map((name) => what(name).id);
		await e.send({ t: 'place', id, at: ids.map((x) => ({ id: x, bind: together })) });
	}
	const free = a.unbind === undefined ? [] : texts(a.unbind, 'unbind').map((x) => what(x).id);
	if (free.length) await e.send({ t: 'place', id, at: free.map((x) => ({ id: x, bind: null })) });
	return [t];
}

/** Boxes that lie over each other, which is seldom meant. */
function overlaps(v: RoomView, t: ViewThing): string[] {
	const all = standing(v, t).filter((x) => x.tab && x.box);
	return all.flatMap((a, i) =>
		all
			.slice(i + 1)
			.filter((b) => a.tab === b.tab && hits(a.box!, b.box!))
			.map((b) => `${a.name} and ${b.name} overlap`)
	);
}

/** `notes` takes what is worth saying beside the draft's own lines. */
type Editing = (e: Edit, a: Args, notes: string[]) => Promise<ViewThing[]>;

async function loadFile(e: Edit, a: Args, notes: string[]): Promise<ViewThing[]> {
	const done = await load(e, {
		file: need(a, 'file'),
		thing: need(a, 'thing'),
		table: need(a, 'table'),
		open: a.players_may_see === true
	});
	notes.push(...done.notes);
	return [done.t];
}

const EDITS: Record<string, Editing> = {
	edit_things: editThings,
	edit_fields: editFields,
	edit_table: editTable,
	load: loadFile,
	set_rules: setRules,
	arrange
};

async function reading(bridge: Bridge, a: Args): Promise<Content[]> {
	await bridge.refresh();
	const v = bridge.view;
	const text = (says: string): Content[] => [{ type: 'text', text: says }];
	if (a.thing === undefined) return text(overview(v, bridge.online, bridge.heard));
	const t = find.thing(v, need(a, 'thing'));
	if (a.field === undefined) return text(thingText(v, t));
	const f = find.field(v, t, need(a, 'field'));
	if (f.kind === 'image') return picture(bridge.site, String(f.value ?? ''));
	if (f.kind === 'table' && a.column !== undefined) {
		const c = find.column(f, need(a, 'column'));
		const cell = find.row(f, a.row ?? 1).cells[c.id];
		if (c.kind === 'image') return picture(bridge.site, String(cell ?? ''));
	}
	return text(fieldText(v, t, f, true));
}

async function answer(bridge: Bridge, name: string, a: Args): Promise<Content[]> {
	const text = (says: string): Content[] => [{ type: 'text', text: says }];
	const edit = Object.hasOwn(EDITS, name) && EDITS[name];
	if (edit) {
		let touched: ViewThing[] = [];
		const notes: string[] = [];
		const lines = await bridge.edit(async (e) => void (touched = await edit(e, a, notes)));
		const said = [...new Set(lines.map((w) => read(w)).filter(Boolean))];
		const v = bridge.view;
		const now = touched.flatMap((t) => v.things.find((x) => x.id === t.id) ?? []);
		const warn = now.flatMap((t) => [
			...troubles(v, t),
			...(name === 'arrange' ? overlaps(v, t) : [])
		]);
		const n = bridge.changes.length;
		return text(
			[
				said.length ? 'In the draft now:' : 'Nothing changes: it was so already.',
				...said.map((x) => `- ${x}`),
				...notes,
				...(warn.length ? ['Look at this:', ...warn.map((x) => `- ${x}`)] : []),
				`The draft has ${n} of at most ${CAPS.draft} changes, and nobody else sees it until apply.`
			].join('\n')
		);
	}
	switch (name) {
		case 'join':
			await bridge.join(need(a, 'link'));
			return text(overview(bridge.view, bridge.online, bridge.heard));
		case 'read':
			return reading(bridge, a);
		case 'review': {
			await bridge.refresh();
			const lines = bridge.changes.map((w, i) => `${i + 1}. ${read(w) || '(changes nothing)'}`);
			return text(lines.length ? lines.join('\n') : 'The draft is empty.');
		}
		case 'apply': {
			const waits = await bridge.apply(need(a, 'asked'));
			return text(
				waits
					? 'It waits for a GM now, and nothing has changed yet. What came of it is told on a later call.'
					: 'It is in the room. undo takes it back.'
			);
		}
		case 'undo':
			return text(await bridge.undo());
		case 'discard': {
			const n = bridge.discard(count(a, 'from'));
			return text(n ? `Dropped ${n} changes.` : 'There was nothing to drop.');
		}
	}
	throw new Refused(`There is no tool ${name}.`);
}

/** Runs one tool. What was wrong comes back as words, for Claude to put right. */
export function call(bridge: Bridge, name: string, args: Args): Promise<Said> {
	return bridge.inTurn(async () => {
		let said: Said;
		try {
			said = { content: await answer(bridge, name, args) };
		} catch (e) {
			// A fault of this program's own is told without what it held.
			const why = e instanceof Refused ? e.message : 'Something went wrong in this server.';
			if (!(e instanceof Refused)) console.error(e instanceof Error ? e.stack : e);
			const none = Object.hasOwn(EDITS, name) ? '\nNothing of this call is in the draft.' : '';
			said = { content: [{ type: 'text', text: why + none }], isError: true };
		}
		const news = bridge.takeNews();
		if (news.length) said.content.unshift({ type: 'text', text: news.join('\n') });
		for (const c of said.content)
			if (c.type === 'text' && c.text.length > LONGEST)
				c.text = `${c.text.slice(0, LONGEST)}\n… and more: read a part of it.`;
		return said;
	});
}
