// A room as text for Claude: names and labels, never ids, and only what its person is sent.
import { render, type Name } from 'engine/formula';
import { EVENTS } from '../../web/worker/given';
import { namesIn, rowNames } from '../../web/worker/names';
import type {
	LogEntry,
	RoomView,
	ViewColumn,
	ViewField,
	ViewRow,
	ViewRule,
	ViewThing
} from '../../web/worker/protocol';
import { read } from '../../web/worker/say';
import { GM } from '../../web/worker/tree';
import { callIt, columnsOf, oneLine, pathOf, roomOf, rowName, rowsOf } from './find';

/** The dots of a sheet are 16px apart, and Claude counts in them. */
export const DOT = 16;
const CUT = 200;
const ROWS = 20;
const THINGS = 300;
const HEARD = 10;

const cut = (s: string, whole: boolean) =>
	whole || s.length <= CUT ? s : `${s.slice(0, CUT)}… (${s.length - CUT} more letters)`;
const ticks = (b: readonly boolean[]) =>
	`${b.filter(Boolean).length} of ${b.length} ticked (${b.map((x) => (x ? 'x' : '.')).join('')})`;

/** Said to be one, as only this site's own can be looked at. */
export function pictureText(value: string): string {
	if (!value) return 'none';
	return /^\/(?!\/)/.test(value) ? '[picture]' : '[picture kept on another site]';
}

export function valueText(kind: string, value: unknown, whole = false): string {
	if (value === undefined || value === null || value === '') return '(empty)';
	if (kind === 'image') return pictureText(String(value));
	if (kind === 'track' && Array.isArray(value)) return ticks(value);
	if (kind === 'tags' && Array.isArray(value)) return value.join(', ') || '(none)';
	if (kind === 'resource' && typeof value === 'object') {
		const { cur, max } = value as { cur: number; max: number };
		return `${cur} of ${max}`;
	}
	return cut(typeof value === 'object' ? JSON.stringify(value) : String(value), whole);
}

const namesOn = (v: RoomView, t: ViewThing, f?: ViewField): Name[] => [
	...(f?.kind === 'table' ? rowNames(columnsOf(f)) : []),
	...namesIn(v.things, t.id)
];

/** A table, clock or button that is stored as `<thing>!<field or column>`. */
function stored(v: RoomView, on: ViewThing, id: string): string {
	const at = id.indexOf('!');
	const [where, what] = at < 0 ? [on.id, id] : [id.slice(0, at), id.slice(at + 1)];
	const t = v.things.find((x) => x.id === where);
	if (!t) return 'something this person can’t see';
	const of = t.id === on.id ? '' : `${callIt(v, t)}!`;
	if (!what) return callIt(v, t);
	for (const f of t.fields) {
		if (f.id === what) return `${of}${f.label}`;
		const c = columnsOf(f).find((x) => x.id === what);
		if (c) return `${of}${f.label}[${c.name}]`;
	}
	return 'something that is gone';
}

function heard(v: RoomView, on: ViewThing, when: ViewRule['when']): string {
	if ('tick' in when) return `clock ${stored(v, on, when.tick)}`;
	const [id, event] = when.press.split('!');
	const scene = () => stored(v, on, `${id}!`);
	if (event === EVENTS.mark) return `marked ${scene()}`;
	if (event === EVENTS.go) return `arrives ${scene()}`;
	if (event === EVENTS.within) return `arrives_within ${scene()}`;
	return `press ${stored(v, on, when.press)}`;
}

function rulesText(v: RoomView, t: ViewThing, of: ViewField | ViewColumn, names: Name[]) {
	return ((of.rules ?? []) as readonly ViewRule[]).map((r, i) => {
		const cond = r.if ? `, if ${render(r.if, names)}` : '';
		const does = r.then.map((line) => render(line, names)).join(' ; ') || 'nothing yet';
		const deaf = r.deaf ? ' (never runs: its writer can’t see what it hears)' : '';
		return `rule ${i + 1}: when ${heard(v, t, r.when)}${cond}: ${does}${deaf}`;
	});
}

const formulaText = (text: string | undefined, names: Name[]) =>
	text ? `=${render(text, names)}` : '';

function columnText(v: RoomView, t: ViewThing, f: ViewField, c: ViewColumn): string {
	const names = namesOn(v, t, f);
	const parts = [
		c.formula && formulaText(c.formula, names),
		c.from && `offers the rows of ${stored(v, t, c.from)}`,
		c.choices?.length && `offers ${c.choices.join(', ')}`,
		c.showIf && `shown if ${formulaText(c.showIf, names)}`,
		c.offWhy && `its condition can't be told: ${c.offWhy}`,
		f.cards && (c.box ? `card ${boxText(c.box)}` : 'not on the card'),
		...rulesText(v, t, c, names)
	].filter(Boolean);
	return `${c.name} (${c.kind})${parts.length ? `: ${parts.join('; ')}` : ''}`;
}

const boxText = (b: { x: number; y: number; w: number; h: number }) =>
	`at ${b.x / DOT},${b.y / DOT} size ${b.w / DOT}x${b.h / DOT}`;

function rowText(f: ViewField, r: ViewRow, i: number, whole: boolean): string {
	const cells = columnsOf(f)
		.filter((c) => c.kind !== 'button')
		.map((c) => {
			if (r.off?.includes(c.id)) return `${c.name}: (hidden)`;
			const why = r.why?.[c.id];
			return `${c.name}: ${why ? `no answer, ${why}` : valueText(c.kind, r.cells[c.id], whole)}`;
		});
	return `${i + 1}. ${cells.join(' | ')}${r.follows?.length ? ' (follows its source)' : ''}`;
}

/**
 * The picked row of a tree and how many it has, and with `whole` the rows themselves. One without
 * rows says no more than that it is empty: its reader may not be let read the table it draws.
 */
function treeText(v: RoomView, t: ViewThing, f: ViewField, whole: boolean) {
	const { nodes, loose = [], value } = f;
	if (!nodes) return { says: valueText(f.kind, ''), rows: [] };
	const called = (n: { name: string }) => cut(oneLine(n.name), whole) || '(no name)';
	const picked = [...nodes, ...loose].find((n) => n.id === value);
	const says = [
		picked ? called(picked) : value ? 'a row off the tree' : 'none picked',
		`${nodes.length} rows`,
		whole && f.from && `draws the rows of ${stored(v, t, f.from)}`
	];
	const marked = (n: { id: string; name: string }) =>
		`${called(n)}${n.id === value ? ' (picked)' : ''}`;
	const depth = new Map<string | null, number>([[null, 0]]);
	const rows = nodes.map((n) => {
		// Each comes after what it hangs from.
		const deep = depth.get(n.parent)! + 1;
		depth.set(n.id, deep);
		return `${'  '.repeat(deep)}- ${marked(n)}`;
	});
	if (loose.length) rows.push(`  not on the tree: ${loose.map(marked).join(', ')}`);
	return { says: says.filter(Boolean).join('; '), rows: whole ? rows : [] };
}

/** A field on one line, or with `whole` all there is of it. */
export function fieldText(v: RoomView, t: ViewThing, f: ViewField, whole = false): string {
	const names = namesOn(v, t);
	const tab = t.tabs?.find((x) => x.id === f.tab);
	const drawn = !!(f.from || f.formula);
	const more = [
		f.kind === 'choice' &&
			f.from &&
			`offers the rows of ${stored(v, t, f.from)}: ${cut((f.options ?? []).join(', '), whole)}`,
		f.kind === 'choice' && !drawn && f.choices?.length && `offers ${f.choices.join(', ')}`,
		f.kind === 'choice' &&
			!f.from &&
			f.formula &&
			`offers what ${formulaText(f.formula, names)} gives`,
		f.showIf && `shown if ${formulaText(f.showIf, names)}${f.off ? ', and is hidden now' : ''}`,
		f.offWhy && `its condition can't be told: ${f.offWhy}`,
		f.pages && 'flips pages',
		f.bind && 'bound with others',
		tab && f.box && `on ${tab.name} ${boxText(f.box)}`
	].filter(Boolean);
	const head = (says: string) =>
		`- ${f.label} (${f.kind}): ${[says, ...more].filter(Boolean).join('; ')}`;
	const under = rulesText(v, t, f, names).map((x) => `  ${x}`);
	if (f.kind === 'tree') {
		const { says, rows } = treeText(v, t, f, whole);
		return [head(says), ...under, ...rows].join('\n');
	}
	if (f.kind !== 'table') {
		const worked = f.kind === 'formula' && formulaText(f.formula, names);
		const value = f.why ? `no answer, ${f.why}` : valueText(f.kind, f.value, whole);
		return [head(worked ? `${value}, from ${worked}` : value), ...under].join('\n');
	}
	const rows = rowsOf(f);
	const shown = whole ? rows : rows.slice(0, ROWS);
	return [
		head(
			[
				`${rows.length} rows`,
				f.from && `takes rows from ${stored(v, t, f.from)}`,
				f.cards && 'shown as cards'
			]
				.filter(Boolean)
				.join('; ')
		),
		...columnsOf(f).map((c) => `  column ${columnText(v, t, f, c)}`),
		...under,
		...shown.map((r, i) => `  ${rowText(f, r, i, whole)}`),
		...(rows.length > shown.length
			? [`  … ${rows.length - shown.length} more rows: read this field alone`]
			: [])
	].join('\n');
}

const nameOf = (v: RoomView, id: string) =>
	id === GM ? 'the GM' : (v.people.find((p) => p.id === id)?.name ?? 'someone');

function whose(v: RoomView, t: ViewThing): string {
	const who = (list: ViewThing['seen'], none: string) =>
		list === 'all' || !list ? 'everyone' : list.map((p) => nameOf(v, p)).join(', ') || none;
	return [
		t.kind,
		t.owner && (t.owner === v.me.id ? 'this person’s own' : `${nameOf(v, t.owner)}’s`),
		t.edit ? 'may be changed' : t.take ? 'may be moved' : '',
		!t.inside && 'closed',
		t.seen && t.seen !== 'all' && `seen by ${who(t.seen, 'the GM only')}`,
		t.edit && t.open && t.open !== 'all' && `open to ${who(t.open, 'the GM only')}`,
		t.x !== undefined && `on the map at ${t.x + 1},${t.y! + 1}`,
		t.marked && 'marked',
		t.group && 'the group is here'
	]
		.filter(Boolean)
		.join('; ');
}

export function thingText(v: RoomView, t: ViewThing): string {
	const held = v.things.filter((x) => x.parent === t.id);
	const placed = held.filter((x) => x.spot);
	return [
		`${pathOf(v, t)} (${whose(v, t)})`,
		t.inside ? '' : 'This person sees only its name and picture.',
		t.tabs?.length ? `Sheet: ${t.tabs.map((x) => x.name).join(', ')}` : '',
		...t.fields.map((f) => fieldText(v, t, f)),
		held.length ? `Holds: ${held.map((x) => `${callIt(v, x)} (${x.kind})`).join(', ')}` : '',
		...placed.map((x) => {
			const tab = t.tabs?.find((y) => y.id === x.spot!.tab)?.name;
			return `- ${callIt(v, x)} stands on ${tab ?? 'no tab'} ${boxText(x.spot!.box)}`;
		})
	]
		.filter(Boolean)
		.join('\n');
}

export function overview(v: RoomView, online: readonly string[], log: readonly Line[]): string {
	const lines: string[] = [];
	const under = (id: string, depth: number) => {
		for (const t of v.things.filter((x) => x.parent === id)) {
			lines.push(`${'  '.repeat(depth)}- ${t.name} (${whose(v, t)})`);
			under(t.id, depth + 1);
		}
	};
	const room = roomOf(v);
	under(room.id, 0);
	const people = v.people.map((p) =>
		[p.name, p.gm && '(GM)', online.includes(p.id) && 'here'].filter(Boolean).join(' ')
	);
	const me = nameOf(v, v.me.id);
	return [
		`Room: ${room.name}. You work for ${me}, ${v.me.gm ? 'a GM: what you apply is in the room at once' : 'a player: what you apply waits until a GM agrees'}.`,
		`People: ${people.join(', ')}`,
		...(room.fields.length
			? ['The room’s own fields:', ...room.fields.map((f) => fieldText(v, room, f))]
			: []),
		`Templates: ${v.templates?.map((x) => x.thing.name).join(', ') || 'none'}`,
		'Things:',
		...lines.slice(0, THINGS),
		...(lines.length > THINGS
			? [`… and ${lines.length - THINGS} more: read a thing to see what it holds`]
			: []),
		...(log.length ? ['Lately:', ...log.slice(-HEARD).map((l) => `- ${lineOf(l)}`)] : [])
	]
		.filter((x) => v.me.gm || !x.startsWith('Templates:'))
		.join('\n');
}
type Line = Pick<LogEntry, 'who' | 'text' | 'kind' | 'as' | 'to' | 'undone'>;

/** Talk is marked as what someone said, or it could pass for something that was done. */
function lineOf({ who, as, to, kind, text, undone }: Line): string {
	const by = as ? `${read(as)} (${read(who)})` : read(who);
	const only = to ? ` to ${read(to)} only` : '';
	return `${by}${kind === 'chat' ? ' says' : ''}${only}: ${cut(read(text), false)}${undone ? ' (taken back)' : ''}`;
}

/** What is wrong on a thing that a change was just made to: Claude would not see it otherwise. */
export function troubles(v: RoomView, t: ViewThing): string[] {
	return t.fields.flatMap((f) => [
		...(f.why ? [`${f.label} has no answer: ${f.why}`] : []),
		...(f.offWhy ? [`${f.label} stays hidden, as its condition can't be told: ${f.offWhy}`] : []),
		...columnsOf(f).flatMap((c) => {
			const bad = rowsOf(f).findIndex((r) => r.why?.[c.id]);
			if (bad < 0) return [];
			const r = rowsOf(f)[bad];
			return [
				`${f.label}[${c.name}] has no answer in row ${bad + 1} ${rowName(f, r)}: ${r.why![c.id]}`
			];
		})
	]);
}
