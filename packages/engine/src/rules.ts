// Rules: when a button is pressed or a clock ticks, change fields and table cells. The
// room runs them (`worker/play.ts`), so a press counts once and nobody can roll the dice
// again. A rule is a formula and lines like `HP -= 1d6`, and it cannot set off another
// event, so every event ends.

import {
	cellOf,
	globalId,
	nameColumn,
	newId,
	tagsIn,
	valueOf,
	type Cell,
	type Character,
	type Column,
	type Doc,
	type Entry,
	type Field,
	type LogLine,
	type Resource,
	type Row,
	type Rule,
	type When
} from './doc';
import {
	FormulaError,
	bool,
	compile,
	compileLine,
	evaluate,
	isErr,
	names,
	num,
	parse,
	parseLine,
	pattern,
	render,
	rolls,
	rowNames,
	same,
	show,
	str,
	unwritable,
	type Code,
	type Err,
	type InRow,
	type Key,
	type Line,
	type Name,
	type Node,
	type Sheet,
	type Val
} from './formula';
import { tally, type Roll, type Rolled } from './dice';
import { spotsOf } from './board';
import { mapSource, nameIn } from './map';
import { read, say, Told, type Said, type Words } from './said';
import { choose, follow, sourceOf, type Source } from './source';
import { apply, equal, get, revert, type Op, type Path } from './sync';

/**
 * What a client asks the room to do. A button in a table names its column and row, a map
 * the row of the node pressed or a blank one for none, a board the token. A tick or a step
 * back names the reading it saw.
 */
export type Act =
	| {
			press: {
				character: string;
				field: string;
				column?: string;
				row?: string;
				token?: string;
				/** Other buttons, by `globalId`, that this same press is one of. */
				also?: string[];
			};
	  }
	| { tick: { clock: string; at: number } }
	| { back: { clock: string; at: number } };

const isObj = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/** Checks an act a client sent. */
export function isAct(v: unknown): v is { id: string; act: Act } {
	if (!isObj(v) || typeof v.id !== 'string' || !isObj(v.act)) return false;
	const { press, tick, back } = v.act;
	if (Object.keys(v.act).length !== 1) return false;
	if (isObj(press)) {
		const opt = (v: unknown) => v === undefined || typeof v === 'string';
		return (
			typeof press.character === 'string' &&
			typeof press.field === 'string' &&
			opt(press.column) &&
			opt(press.row) &&
			opt(press.token) &&
			(press.column === undefined || press.row !== undefined)
		);
	}
	const t = tick ?? back;
	return isObj(t) && typeof t.clock === 'string' && Number.isFinite(t.at);
}

/** One change, as a log line tells it. */
export type News = {
	/** The character it is on, and its field there. */
	on: string;
	field: Field;
	/** A cell's row, or one that came or went, and its column. */
	row?: Row;
	column?: Column;
	/** What it was and is, or + or - for a row. */
	what: string;
};

/** Why a rule stopped. `code` is all that may be told to someone who may not read the rule. */
export type Failure = { why: Words; code?: Code; cond?: true };

/** A rule that a press set off: its dice, whether its lines ran, and why not. */
export type Ran = Listener & { on: string; rolled: Rolled[]; fired: boolean; failed?: Failure };

/** What an act did: ops for everyone, and the ops that take its effects back. */
export type Done = {
	ops: Op[];
	undo: Op[];
	why?: string;
	news?: News[];
	ran?: Ran[];
	/** A rule failed, so all of it was taken back. */
	failed?: true;
};

/**
 * What a room answers for its rules where a rule is its writer's and not everyone may read
 * everything, as `Sheet.other` does for a formula. Without it, every rule reads every character.
 */
export type Asks = {
	/** What a stored condition or line says, and the sheet it reads as things stand now. */
	read(c: Character, stored: string): { text: string; sheet: Sheet };
	/** Whether a rule on this character may hear what set it off. */
	hears(c: Character, rule: Rule): boolean;
	/**
	 * Whether whoever pressed knows of this rule. One they don't fails alone: were the rest taken
	 * back with it, that would tell of it.
	 */
	known(c: Character, l: Listener): boolean;
	/** The table that a list draws its rows on. */
	source(c: Character, f: Field): Source | undefined;
	/** Why a cell isn't a rule's to change, as when it follows its source. */
	held(c: Character, row: InRow, col: Column): Said | undefined;
	/** Whether a field that a stored line changes has nothing to change, as a square off a map. */
	stays?(c: Character, f: Field, stored: string): boolean;
	/** A new row of a list, before a line fills it. */
	row(c: Character, f: Field): Row;
	/** Why a character can't hold what its rules made of it. */
	full(c: Character): Said | undefined;
	/** Each change as it is made, or taken back. */
	wrote(op: Op): void;
};

const everyone = (doc: Doc): Asks => ({
	read: (c, text) => ({ text, sheet: sheetOf(doc, c) }),
	hears: () => true,
	known: () => true,
	source: (_, f) => sourceOf(doc, f.from),
	held: () => undefined,
	row: () => ({ id: newId(), cells: {} }),
	full: () => undefined,
	wrote: () => {}
});

/** Log lines a room keeps. */
export const LOG = 50;

/** Rules that one press may run on one character, each row's counted: a clock hears them all. */
export const MOST_RUN = 2000;
/** Letters that one press may write on one character: a line can double a text each time. */
const MOST_WRITTEN = 2_000_000;
const MOST_TEXT = 20_000;

class Stop extends Told {
	readonly code: Code | undefined;
	constructor(p: string, { code, ...v }: { code?: Code } & Said['v'] = {}) {
		super(say(p, v));
		this.code = code;
	}
}

/** Each path written once, with what it held before, so taking an act back is exact. */
class Writes {
	readonly first = new Map<string, { p: Path; was: unknown }>();
	/** Each list's ids before a row left it or it was reordered, so a row comes back in place. */
	readonly orders = new Map<string, { p: Path; was: string[] }>();
	private letters = 0;

	constructor(
		private doc: Doc,
		private wrote: Asks['wrote']
	) {}

	private do(op: Op) {
		apply(this.doc, op);
		this.wrote(op);
	}

	/** A change is told and taken back by the cell, the row or else the whole value it is in. */
	private whole(p: Path): Path {
		if (p[0] !== 'characters') return p;
		const c = this.doc.characters.find((x) => x.id === p[1]);
		return p.slice(0, c?.fields.find((f) => f.id === p[3])?.kind === 'table' ? 7 : 4);
	}

	op(op: Op) {
		const list = op.k === 'order' ? op.p : op.k === 'del' ? op.p.slice(0, -1) : [];
		const rows = get(this.doc, list);
		if (Array.isArray(rows) && !this.orders.has(JSON.stringify(list))) {
			this.orders.set(JSON.stringify(list), { p: list, was: rows.map((r: Row) => r.id) });
		}
		const p = this.whole(op.p);
		const key = JSON.stringify(p);
		if (op.k !== 'order' && !this.first.has(key)) {
			this.first.set(key, { p, was: structuredClone(get(this.doc, p)) });
		}
		this.do(op);
	}

	set(p: Path, v: unknown) {
		this.op({ k: 'set', p, v });
	}

	/** What a rule's line writes, which is counted. */
	line(p: Path, v: unknown) {
		this.letters += JSON.stringify(v).length;
		if (this.letters > MOST_WRITTEN)
			throw new Stop('it writes too much at once', { code: '#NUM!' });
		this.set(p, v);
	}

	/** Puts back what each path held before, the last first, so a row is back before its cells. */
	undo() {
		for (const { p, was } of [...this.first.values()].reverse()) {
			this.do(was === undefined ? { k: 'del', p } : { k: 'set', p, v: was });
		}
		for (const { p, was } of this.orders.values()) this.do({ k: 'order', p, ids: was });
	}

	/** Takes in writes made after this one's. */
	add(w: Writes) {
		for (const [key, e] of w.first) if (!this.first.has(key)) this.first.set(key, e);
		for (const [key, e] of w.orders) if (!this.orders.has(key)) this.orders.set(key, e);
	}

	changed() {
		return [...this.first.values()]
			.map(({ p, was }) => ({ p, was, now: structuredClone(get(this.doc, p)) }))
			.filter(({ was, now }) => !equal(was, now));
	}

	/** The lists whose order changed, with their ids now and before. */
	reordered() {
		return [...this.orders.values()].flatMap(({ p, was }) => {
			const rows = get(this.doc, p);
			const now = Array.isArray(rows) ? rows.map((r: Row) => r.id) : [];
			return equal(now, was) ? [] : [{ p, now, was }];
		});
	}
}

/** What a character's rules and formulas read. */
export const sheetOf = (doc: Doc, c: Character): Sheet => ({
	...c,
	clocks: doc.clocks,
	others: doc.characters
});

const listensTo = (r: Rule, by: { press: string[] } | { tick: string }) =>
	'press' in by
		? 'press' in r.when && by.press.includes(r.when.press)
		: 'tick' in r.when && r.when.tick === by.tick;

/** A rule set off, and where it stands: on a field, or on a column in one row. */
export type Listener = { rule: Rule; field: Field; column?: Column; row?: InRow };

/** The rules of one character that a press or a turn sets off. */
export type Heard = { on: Character; rules: Listener[] };

/** The kinds a rule can change, and so the only fields and columns whose rules run. */
export const ruled: Field['kind'][] = [
	'number',
	'resource',
	'track',
	'text',
	'choice',
	'tags',
	'table',
	'entries'
];
export const ruledColumns: Column['kind'][] = [
	'number',
	'resource',
	'track',
	'text',
	'choice',
	'tags'
];

/** A row as the log names it: by its first text, or its place. */
function rowName(table: Field, row: Row, rows: Row[]) {
	for (const col of table.columns ?? []) {
		const v = (col.kind === 'text' || col.kind === 'choice') && cellOf(row, col);
		if (v !== undefined && v !== false && String(v).trim()) return String(v).trim();
	}
	const i = rows.indexOf(row);
	return i < 0 ? 'a row' : `row ${i + 1}`;
}

/**
 * The rules on a character that `by` sets off: its fields', and its columns', once for each
 * row. A button in a row, `only`, sets off only that row's.
 */
function listeners(c: Character, by: Parameters<typeof listensTo>[1], only?: InRow): Listener[] {
	const cols = c.fields
		.filter((f) => f.kind === 'table' && (!only || f.id === only.table.id))
		.flatMap((table) =>
			(table.columns ?? [])
				.filter((col) => ruledColumns.includes(col.kind))
				.flatMap((column) =>
					(column.rules ?? [])
						.filter((rule) => listensTo(rule, by))
						.flatMap((rule) =>
							(only ? [only.row] : (valueOf(c, table) as Row[])).map((row) => ({
								rule,
								field: table,
								column,
								row: { table, row }
							}))
						)
				)
		);
	return [
		...c.fields
			.filter((f) => ruled.includes(f.kind))
			.flatMap((field) => (field.rules ?? []).map((rule) => ({ rule, field })))
			.filter(({ rule }) => listensTo(rule, by)),
		...cols
	];
}

const allowed = (all: Heard[], asks: Pick<Asks, 'hears'>) =>
	all
		.map(({ on, rules }) => ({ on, rules: rules.filter(({ rule }) => asks.hears(on, rule)) }))
		.filter(({ rules }) => rules.length);

/**
 * The rules a press of `c`'s button sets off, each with the character it runs on: `c`'s own,
 * and any character's that hears it by `globalId`, as a player's may hear the GM's.
 */
export function heard(
	doc: Doc,
	c: Character,
	button: string,
	row?: InRow,
	asks: Pick<Asks, 'hears'> = everyone(doc),
	also: string[] = []
): Heard[] {
	const far = [globalId(c, { id: button }), ...also];
	const all = doc.characters.map((on) => ({
		on,
		rules:
			on === c ? listeners(on, { press: [button, ...far] }, row) : listeners(on, { press: far })
	}));
	return allowed(all, asks);
}

const why = (v: Err): Words =>
	v.why ? say('{code} ({why})', { code: v.err, why: v.why as Said }) : v.err;

const failure = (e: unknown): Failure => {
	if (e instanceof Stop) return { why: e.said, code: e.code };
	if (e instanceof FormulaError) return { why: e.said, code: '#ERROR!' };
	throw e;
};

/** Whether a rule's condition holds. One that looks for what isn't there doesn't. */
function test(
	{ rule, row }: Listener,
	on: Character,
	asks: Pick<Asks, 'read'>,
	roll?: Roll,
	rolled?: Rolled[]
): boolean {
	if (!rule.if?.trim()) return true;
	const { text, sheet } = asks.read(on, rule.if);
	const b = bool(evaluate(parse(text), sheet, roll, rolled, row));
	if (!isErr(b)) return b;
	if (b.err === '#N/A') return false;
	throw new Stop('its condition is {answer}', { code: b.err, answer: why(b) });
}

/**
 * Whether a rule would run now, or why its condition can't be told. Dice can't be known before
 * the room rolls them, so such a condition may hold.
 */
export function holdsNow(l: Listener, on: Character, asks: Pick<Asks, 'read'>): boolean | Failure {
	try {
		const { text } = asks.read(on, l.rule.if ?? '');
		return !text.trim() || rolls(parse(text)) || test(l, on, asks);
	} catch (e) {
		return failure(e);
	}
}

/** Whether pressing a button, or a button column in `row`, would do anything now, or why not. */
export function ready(doc: Doc, c: Character, button: string, row?: InRow): true | string {
	const asks = everyone(doc);
	const all = heard(doc, c, button, row, asks);
	if (!all.length)
		return 'No rule listens to it yet: give a field or column a rule for when it is pressed.';
	return (
		all.some(({ on, rules }) => rules.some((l) => holdsNow(l, on, asks) === true)) ||
		"None of its rules' conditions hold now."
	);
}

/** A rule as a button's hint tells it: on whom it runs, blank for the button's own character. */
export type Would = { on: string; if?: string; then: readonly string[]; known: Name[] };

/**
 * A button's hover hint: a line for each rule its press sets off, after the names of the other
 * characters it runs on. `when` words a line that has a condition.
 */
export function hinted(
	all: readonly Would[],
	when = (then: string, cond: string) => `${then} (if ${cond})`
): string[] {
	// Characters made from one template share their rules, so each line is shown once.
	const lines = new Map<string, Set<string>>();
	for (const { on, if: cond, then, known } of all) {
		const does = then.map((l) => render(l, known)).join('; ');
		const text = cond?.trim() ? when(does, render(cond, known)) : does;
		lines.set(text, (lines.get(text) ?? new Set()).add(on));
	}
	return [...lines].flatMap(([text, who]) => {
		const others = [...who].filter(Boolean);
		return [
			...(who.has('') ? [text] : []),
			...(others.length ? [`${others.join(', ')}: ${text}`] : [])
		];
	});
}

/** The hint of a button of this doc, then `why` it can't be pressed. */
export function hint(
	doc: Doc,
	c: Character,
	button: string,
	why: true | string,
	row?: InRow
): string {
	const all = heard(doc, c, button, row).flatMap(({ on, rules }) => {
		const known = names(sheetOf(doc, on));
		return rules.map(({ rule, row }) => ({
			...rule,
			on: on === c ? '' : on.name,
			known: row ? [...rowNames(row.table), ...known] : known
		}));
	});
	return [...hinted(all), ...(why === true ? [] : [why])].join('\n');
}

function calc(op: string, base: number, x: number): number {
	const n = op === '=' ? x : op === '+=' ? base + x : base - x;
	if (!Number.isFinite(n)) throw new Stop('its number is too big', { code: '#NUM!' });
	return n;
}

const stop = (v: Err) => new Stop('{answer}', { code: v.err, answer: why(v) });

function number(v: Val): number {
	const n = num(v);
	if (isErr(n)) throw stop(n);
	return n;
}

/** What a value of this kind becomes, as a line sets it. */
function changed(kind: Name['kind'], now: unknown, op: Line['op'], v: Val, prop?: string) {
	switch (kind) {
		case 'number':
			return calc(op, (now as number | undefined) ?? 0, number(v));
		case 'resource': {
			const r = now as Resource;
			const key = prop === 'max' ? 'max' : 'cur';
			return { ...r, [key]: calc(op, r[key], number(v)) };
		}
		case 'track': {
			const boxes = now as boolean[];
			if (prop === 'boxes') {
				const s = text(v);
				if (!/^[x.]*$/i.test(s))
					throw new Stop('boxes are x (ticked) and . (empty), not "{text}"', { text: s });
				if (s.length > 100) throw new Stop('a track holds at most 100 boxes');
				return [...s].map((ch) => ch !== '.');
			}
			if (prop === 'max') {
				const n = Math.min(100, Math.max(0, Math.round(calc(op, boxes.length, number(v)))));
				return Array.from({ length: n }, (_, i) => boxes[i] ?? false);
			}
			const n = Math.round(calc(op, boxes.filter(Boolean).length, number(v)));
			return boxes.map((_, i) => i < n);
		}
		case 'tags': {
			const tags = (now as string[] | undefined) ?? [];
			const given = tagsIn(text(v));
			const next =
				op === '='
					? given
					: op === '+='
						? [...tags, ...given.filter((g) => !tags.some((x) => same(x, g)))]
						: tags.filter((x) => !given.some((g) => same(x, g)));
			// An empty cell stays empty rather than storing no tags.
			return next.length || now !== undefined ? next : now;
		}
		default:
			return text(v);
	}
}

function text(v: Val): string {
	const s = str(v);
	if (isErr(s)) throw stop(s);
	if (s.length > MOST_TEXT) throw new Stop('its text is too long', { code: '#NUM!' });
	return s;
}

/**
 * Runs one line on a character. In a row, the table's columns name that row's cells,
 * before any field.
 */
function line(
	stored: string,
	doc: Doc,
	c: Character,
	w: Writes,
	asks: Asks,
	roll: Roll,
	rolled: Rolled[],
	row?: InRow
) {
	const { text, sheet } = asks.read(c, stored);
	const l = parseLine(text);
	const { target, op } = l;
	const value = (expr: Node) => {
		const v = evaluate(expr, sheet, roll, rolled, row);
		if (isErr(v)) throw stop(v);
		return v;
	};
	const v = l.cells ? undefined : value(l.expr);

	const byRef = (id: string) => target.t === 'ref' && target.id === id;
	const named = (s: string) => target.t === 'name' && same(s, target.s);
	const at = target.t === 'name' && target.s.startsWith('@');
	const col = row?.table.columns?.find(
		(x) => byRef(x.id) || (target.t === 'name' && same(x.name, target.s.replace(/^@/, '')))
	);
	if (at && !col) throw new Stop('this row has no column "{name}"', { name: target.s.slice(1) });
	const field = col ? undefined : c.fields.find((f) => byRef(f.id) || named(f.label));
	const clock = col || field ? undefined : doc.clocks.find((k) => byRef(k.id) || named(k.name));
	const kind: Name['kind'] = col?.kind ?? field?.kind ?? (clock ? 'clock' : undefined);
	if (!kind) {
		throw target.t === 'ref'
			? new Stop('it changes a field that was deleted')
			: new Stop('nothing is called "{name}"', { name: target.s });
	}
	const refused =
		target.col !== undefined
			? "can't be changed by a rule"
			: unwritable(kind, target.prop, op, !!l.cells);
	if (refused)
		throw new Stop('{name} {why}', {
			name: col?.name ?? field?.label ?? clock!.name,
			why: refused
		});
	if (field?.kind === 'table' || field?.kind === 'entries') {
		const cells = l.cells?.map(({ key, expr }) => ({ key, v: value(expr) }));
		return list(c, field, w, asks, op, v, cells);
	}
	const held = col && asks.held(c, row!, col);
	if (held) throw new Stop('{name} {why}', { name: col.name, why: held });
	if (field && asks.stays?.(c, field, stored))
		throw new Stop('{name} is nowhere', { code: '#N/A', name: field.label });

	const prop = target.prop?.toLowerCase();
	const [p, now] = col
		? [
				['characters', c.id, 'values', row!.table.id, row!.row.id, 'cells', col.id],
				cellOf(row!.row, col)
			]
		: [['characters', c.id, 'values', field!.id], valueOf(c, field!)];
	const next = changed(kind, now, op, v!, prop);
	// A blank value reads as its kind's blank, so writing that would only store it.
	if (!equal(now, next)) w.line(p, next);
}

/**
 * Adds to a table or entries list a row named `v`, or filled from `cells`, or takes out every
 * one named `v`. A table drawing on a source adds the source's row of that name, following it.
 */
function list(
	c: Character,
	f: Field,
	w: Writes,
	asks: Asks,
	op: Line['op'],
	v: Val | undefined,
	cells: { key: Key; v: Val }[] = []
) {
	const p = ['characters', c.id, 'values', f.id];
	const name = v === undefined ? undefined : text(v).trim();
	if (op === '+=' && name === '') {
		throw f.kind === 'entries'
			? new Stop('an entry added to {field} needs a name', { field: f.label })
			: new Stop('a row added to {field} needs a name', { field: f.label });
	}
	if (f.kind === 'entries') {
		const now = valueOf(c, f) as Entry[];
		if (op === '-=') {
			const next = now.filter((e) => !same(e.name, name!));
			if (name && next.length < now.length) w.set(p, next);
			return;
		}
		const e: Entry = { name: name ?? '', text: '' };
		for (const { key, v } of cells) {
			const part = key.t === 'name' && (['name', 'text'] as const).find((k) => same(k, key.s));
			if (!part) throw new Stop('an entry has only a Name and a Text');
			e[part] = text(v);
		}
		w.set(p, [...now, e]);
		return;
	}
	if (f.follows) throw new Stop("{name} keeps only its map's current place", { name: f.label });
	const cols = f.columns ?? [];
	const key = nameColumn({ columns: cols });
	const named = (r: Row, k: Column | undefined, s: string) =>
		!!k && same(String(r.cells[k.id] ?? ''), s);
	if (op === '-=') {
		// A copy, as each one taken out leaves the list itself.
		for (const r of [...(valueOf(c, f) as Row[])]) {
			if (name && named(r, key, name)) w.op({ k: 'del', p: [...p, r.id] });
		}
		return;
	}
	let row: Row = asks.row(c, f);
	if (name !== undefined) {
		if (!key) throw new Stop('{name} has no column to name a row by', { name: f.label });
		row.cells[key.id] = name;
	}
	for (const { key: k, v } of cells) {
		const col = cols.find((x) => (k.t === 'ref' ? x.id === k.id : same(x.name, k.s)));
		if (!col) {
			throw k.t === 'name'
				? new Stop('{field} has no column "{name}"', { field: f.label, name: k.s })
				: new Stop('a column of {field} was deleted', { field: f.label });
		}
		const no = unwritable(col.kind, undefined, '=');
		if (no) throw new Stop('{name} {why}', { name: col.name, why: no });
		const cell = changed(col.kind, cellOf(row, col), '=', v) as Cell | undefined;
		if (cell === undefined || cell === '') delete row.cells[col.id];
		else row.cells[col.id] = cell;
	}
	const src = asks.source(c, f);
	const given = key && row.cells[key.id];
	if (src && given !== undefined) {
		const item = src.rows.find((r) => named(r, nameColumn(src), String(given)));
		if (!item) throw new Stop('{table} has no "{name}"', { table: src.name, name: String(given) });
		row = choose(src, item, row, cols);
	}
	if (Array.isArray(c.values[f.id])) w.line([...p, row.id], row);
	else w.line(p, [row]);
}

/**
 * Runs the rules an event set off. All their conditions are tested first, on every character,
 * so that no rule's lines stop another from running. A rule that fails takes back all that the
 * event did to its character; whether the rest goes too is `fire`'s to say.
 */
function run(doc: Doc, all: Heard[], w: Writes, asks: Asks, roll: Roll): Ran[] {
	const tested = all.map(({ on, rules }) => {
		const ran = rules.slice(0, MOST_RUN).map((l): Ran => {
			const r: Ran = { ...l, on: on.id, rolled: [], fired: false };
			try {
				r.fired = test(l, on, asks, roll, r.rolled);
			} catch (e) {
				r.failed = { ...failure(e), cond: true };
			}
			return r;
		});
		if (rules.length > MOST_RUN)
			ran[0].failed = {
				why: say('more than {n} rules would run', { n: MOST_RUN })
			};
		return { on, ran };
	});
	for (const { on, ran } of tested) {
		const mine = new Writes(doc, asks.wrote);
		for (const r of ran.some((r) => r.failed) ? [] : ran.filter((r) => r.fired)) {
			try {
				for (const text of r.rule.then) {
					if (text.trim()) line(text, doc, on, mine, asks, roll, r.rolled, r.row);
				}
			} catch (e) {
				r.failed = failure(e);
				break;
			}
		}
		const last = ran.filter((r) => r.fired).at(-1);
		const full = last && asks.full(on);
		if (full) last.failed ??= { why: full };
		if (ran.some((r) => r.failed)) {
			mine.undo();
			for (const r of ran) r.fired = false;
		} else w.add(mine);
	}
	return tested.flatMap(({ ran }) => ran);
}

/** A value as the log shows it. */
function shown(kind: Name['kind'], v: unknown): string {
	if (v === undefined) return '—';
	if (kind === 'resource') return `${(v as Resource).cur}/${(v as Resource).max}`;
	if (kind === 'track' && Array.isArray(v)) return `${v.filter(Boolean).length}/${v.length}`;
	if (kind === 'tags' && Array.isArray(v)) return v.length ? v.join(', ') : '—';
	if (typeof v === 'number') return show(v);
	if (typeof v === 'string') return `"${v.length > 24 ? `${v.slice(0, 23)}…` : v}"`;
	return String(v);
}

/** A change as the log shows it; a track whose count stays shows its boxes instead. */
function change(kind: Name['kind'], was: unknown, now: unknown): string {
	const [a, b] = [shown(kind, was), shown(kind, now)];
	return kind === 'track' && a === b && Array.isArray(was) && Array.isArray(now)
		? `${pattern(was)} → ${pattern(now)}`
		: `${a} → ${b}`;
}

/** What `a` has that `b` lacks, one for one. */
function extra<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): T[] {
	const left = [...b];
	return a.filter((x) => {
		const i = left.findIndex((y) => eq(x, y));
		if (i >= 0) left.splice(i, 1);
		return i < 0;
	});
}

type Changes = ReturnType<Writes['changed']>;

/** What changed, each part apart. The clock that moved is the title's. */
function newsOf(doc: Doc, changes: Changes): News[] {
	// A row added or taken out is told as that, not by its cells.
	const whole = new Set(changes.filter(({ p }) => p.length === 5).map(({ p }) => p[4]));
	return changes.flatMap(({ p, was, now }): News[] => {
		if (p[0] === 'clocks') return [];
		const c = doc.characters.find((x) => x.id === p[1])!;
		const field = c.fields.find((x) => x.id === p[3])!;
		const at = { on: c.id, field };
		// A map's move and a board's pick are the title's, and a table following a map moves
		// with it.
		if (field.kind === 'map' || field.kind === 'board' || field.follows) return [];
		if (field.kind === 'entries' || (field.kind === 'table' && p.length <= 5)) {
			const all = (v: unknown) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
			const entries = field.kind === 'entries';
			const eq = (x: unknown, y: unknown) =>
				entries ? equal(x, y) : (x as Row).id === (y as Row).id;
			const told = (what: string) => (x: unknown) =>
				entries
					? { ...at, what: `${what} ${(x as Entry).name.trim() || 'an entry'}` }
					: { ...at, what, row: x as Row };
			return [
				...extra(all(now), all(was), eq).map(told('+')),
				...extra(all(was), all(now), eq).map(told('-'))
			];
		}
		if (field.kind !== 'table') return [{ ...at, what: change(field.kind, was, now) }];
		const row = (valueOf(c, field) as Row[]).find((r) => r.id === p[4]);
		const column = field.columns?.find((x) => x.id === p[6]);
		if (!row || !column || whole.has(p[4])) return [];
		return [{ ...at, row, column, what: change(column.kind, was, now) }];
	});
}

/** A change in words, as `Statuses Poison: Left 3 → 2`, its row called `row`. */
export const newsText = ({ field, column, what }: News, row = ''): string =>
	column
		? `${field.label} ${row}: ${column.name} ${what}`
		: [field.label, what, row].filter(Boolean).join(' ');

/** What an event did, one part per character. */
function describe(doc: Doc, news: News[], ran: Ran[]): string[] {
	return doc.characters.flatMap((c) => {
		const called = (f: Field, row?: Row) => (row ? rowName(f, row, valueOf(c, f) as Row[]) : '');
		const mine = ran.filter((r) => r.on === c.id);
		const parts = [
			...news.filter((n) => n.on === c.id).map((n) => newsText(n, called(n.field, n.row))),
			...mine.flatMap(({ field, column, row, failed }) => {
				if (!failed) return [];
				const owner = column
					? `${field.label} ${called(field, row?.row)}: ${column.name}`
					: field.label;
				return [`${owner}'s rule${failed.cond ? '' : ' stopped'}: ${read(failed.why)}`];
			})
		];
		const dice = tally(mine.flatMap((r) => r.rolled));
		return parts.length || dice
			? [`${c.name}: ${parts.join(', ')}${dice ? `${parts.length ? ' ' : ''}(${dice})` : ''}`]
			: [];
	});
}

/** The ops that add `line` to the log, dropping the oldest past `LOG`. */
function logged(doc: Doc, line: LogLine): Op[] {
	const old = doc.log?.slice(0, Math.max(0, doc.log.length + 1 - LOG)) ?? [];
	const ops: Op[] = doc.log
		? [
				{ k: 'set', p: ['log', line.id], v: line },
				...old.map((l): Op => ({ k: 'del', p: ['log', l.id] }))
			]
		: [{ k: 'set', p: ['log'], v: [line] }];
	for (const op of ops) apply(doc, op);
	return ops;
}

const none = (why?: string): Done => ({ ops: [], undo: [], why });

/**
 * Does `act` to `doc` in place, as the room does: runs the rules it sets off and logs what
 * changed. A tick or step back from a reading the clock has left does nothing, so two
 * people pressing Next at once move it once.
 */
export function fire(doc: Doc, act: Act, roll: Roll, at = Date.now(), room?: Asks): Done {
	const asks = room ?? everyone(doc);
	const w = new Writes(doc, asks.wrote);
	let ran: Ran[] = [];
	let title = '';
	let stays = '';
	let tick: { clock: string; to: number } | undefined;

	if ('press' in act) {
		const { character, field, column, row, token, also } = act.press;
		const c = doc.characters.find((x) => x.id === character);
		const f = c?.fields.find((x) => x.id === field);
		let b: { id: string; label: string } | undefined;
		let inRow: InRow | undefined;
		let moved = false;
		if (c && f?.kind === 'map') {
			// The move comes first, so its rules read the node pressed.
			const src = mapSource(doc, f);
			const to = src?.rows.find((x) => x.id === row);
			// A blank row is to be nowhere.
			if (!src || (!to && row !== '')) return none('that place is gone');
			if (valueOf(c, f) === row) return none();
			const from = src.rows.find((x) => x.id === valueOf(c, f));
			w.set(['characters', c.id, 'values', f.id], row);
			b = f;
			title = `${f.label} ${from ? nameIn(src, from) : '—'} → ${to ? nameIn(src, to) : '—'}`;
			moved = true;
		} else if (c && f?.kind === 'board') {
			// The pick comes first, so the rules that hear it read the token pressed.
			const on = spotsOf(doc, f, true);
			const all = [...on.spots, ...on.loose];
			const to = all.find((s) => s.id === token);
			if (!to) return none('that token is gone');
			if (valueOf(c, f) === to.id) return none();
			const from = all.find((s) => s.id === valueOf(c, f));
			w.set(['characters', c.id, 'values', f.id], to.id);
			b = f;
			title = `${f.label} ${from ? from.name : '—'} → ${to.name}`;
			moved = true;
		} else if (c && f?.kind === 'button') {
			b = f;
			title = f.label;
		} else if (c && f?.kind === 'table') {
			const rows = valueOf(c, f) as Row[];
			const col = f.columns?.find((x) => x.id === column && x.kind === 'button');
			const at = rows.find((x) => x.id === row);
			if (col && at) {
				b = { id: col.id, label: col.name };
				inRow = { table: f, row: at };
				title = `${col.name} · ${f.label} ${rowName(f, at, rows)}`;
			}
		}
		if (!c || !b) return none('that button is gone');
		ran = run(doc, heard(doc, c, b.id, inRow, asks, also), w, asks, roll);
		if (!room && !moved && !ran.some((r) => r.fired || r.failed)) {
			return none(`${b.label}: none of its rules' conditions hold now`);
		}
	} else {
		const { clock, at: from } = 'tick' in act ? act.tick : act.back;
		const k = doc.clocks.find((x) => x.id === clock);
		if (!k || k.now !== from) return none();
		if ('tick' in act) {
			w.set(['clocks', k.id, 'now'], from + 1);
			const all = doc.characters.map((on) => ({ on, rules: listeners(on, { tick: k.id }) }));
			ran = run(doc, allowed(all, asks), w, asks, roll);
			title = `${k.name} ${from} → ${from + 1}`;
			stays = `${k.name} stays at ${from}`;
			tick = { clock: k.id, to: from + 1 };
		} else {
			// Back takes the last tick to this reading back, its rules' effects with it.
			const last = [...(doc.log ?? [])]
				.reverse()
				.find((l) => l.tick?.clock === k.id && l.tick.to === from)?.tick;
			for (const op of last ? revert(doc, last.ops, last.undo) : []) w.op(op);
			if (k.now === from) w.set(['clocks', k.id, 'now'], from - 1);
			title = `Back: ${k.name} ${from} → ${from - 1}`;
		}
	}

	const by = (id: string) => doc.characters.find((c) => c.id === id)!;
	const failed = ran.some((r) => r.failed && asks.known(by(r.on), r));
	if (failed) {
		w.undo();
		title = stays || title;
		tick = undefined;
	}
	// Rows drawn from a table these rules changed follow in the same event, so Back and ⌘Z
	// take both back. A room has its own rows follow.
	if (!room) follow(doc, (op) => w.op(op));
	const changed = w.changed();
	const moved = w.reordered();
	// A row a table lost is deleted: a set of nothing cannot take it out of its list.
	const ops: Op[] = [
		...changed.map(({ p, now }): Op =>
			now === undefined ? { k: 'del', p } : { k: 'set', p, v: now }
		),
		...moved.map(({ p, now }): Op => ({ k: 'order', p, ids: now }))
	];
	// Last first, as `Writes.undo`, then each list back in its order.
	const undo: Op[] = [
		...[...changed]
			.reverse()
			.map(({ p, was }): Op =>
				was === undefined ? { k: 'del', p } : { k: 'set', p, v: structuredClone(was) }
			),
		...moved.map(({ p, was }): Op => ({ k: 'order', p, ids: was }))
	];
	// Back's writes are its tick's backwards, so its line reads them in the tick's order.
	const news = newsOf(doc, 'back' in act ? [...changed].reverse() : changed);
	const did: Done = { ops, undo, news, ran, ...(failed && { failed }) };
	// Each of a room's people reads a line of their own.
	if (room) return did;
	const text = [title, ...describe(doc, news, ran)].join(' · ');
	const entry: LogLine = { id: newId(), at, text, ...(tick && { tick: { ...tick, ops, undo } }) };
	return { ...did, ops: [...ops, ...logged(doc, entry)] };
}

/** A rule as typed, with labels swapped for ids; a line that cannot be read stays as typed. */
export function compileRule(rule: Rule, known: Name[]): Rule {
	const keep = (f: () => string, text: string) => {
		try {
			return f();
		} catch (e) {
			if (!(e instanceof FormulaError)) throw e;
			return text;
		}
	};
	const cond = rule.if?.trim() ? { if: keep(() => compile(rule.if!, known), rule.if!) } : {};
	return { ...rule, ...cond, then: rule.then.map((l) => keep(() => compileLine(l, known), l)) };
}
