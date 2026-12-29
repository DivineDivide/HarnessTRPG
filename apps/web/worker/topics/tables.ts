// A table field: its rows, which whoever may change the thing fills, its columns, and rows
// drawn from another table. A row stays plain cells; `rows.ts` is what each person sees of it.
import { lay, room, spot } from 'engine/cards';
import { blank, fits, tagsIn, uniqueLabel, type Cell, type Column, type Row } from 'engine/doc';
import { onSheet, type Box } from 'engine/layout';
import { nameColumn, type Source } from 'engine/source';
import { equal } from 'engine/sync';
import {
	labelOf,
	valueOf,
	type Field,
	type FieldData,
	type FieldKind,
	type Fixed
} from '../fields';
import type { Answers } from '../formulas';
import { KIND, type Typing } from '../kinds';
import { written } from '../kinds/formula';
import {
	asField,
	blankCells,
	boxesIn,
	COLUMN_KINDS,
	held,
	MOST_COLUMNS,
	MOST_ROWS,
	newColumn,
	READY,
	type ColumnKind
} from '../kinds/table';
import { MOST_BOXES } from '../kinds/track';
import { readNumber } from '../kinds/typed';
import { bytes, cleanLabel, cleanText, LIMITS, TableError } from '../limits';
import { roomClock } from '../play';
import {
	columnsOf,
	drawsUnread,
	follows,
	offered,
	rowName,
	rowsOf,
	sourceFor,
	sourceName,
	sourcesOf,
	taken
} from '../rows';
import { link, say, type Words } from '../say';
import { sign } from '../sheet';
import type { Result, Table } from '../table';
import { newId, type Thing, type Viewer } from '../tree';
import { editField, fieldOn } from './fields';
import { fieldOfKind, type On } from './kinds';

type OnRow = On & { row: string };
type OnColumn = On & { column: string };
type OnCell = OnRow & OnColumn;
/** Cells by their columns, as typed: of the row with this id, or of a new one. */
type Filled = { row?: string; cells: Record<string, string> };

const gone = () => new TableError(say('That is gone.'));

const find = <T extends { id: string }>(list: readonly T[], id: string): T => {
	const x = list.find((x) => x.id === id);
	if (!x) throw gone();
	return x;
};

/** Where a row or a column goes, counted without it. */
function placeIn(length: number, to: number): number {
	if (!Number.isInteger(to) || to < 0 || to > length)
		throw new TableError(say('There is no such place.'));
	return to;
}

/** A table field to change, holding rows and columns of its own whatever it held before. */
function editTable(table: Table, thing: Thing, f: Field) {
	const own = editField(table.tree.edit(thing), f.id);
	own.value = valueOf(own as Field) as Row[];
	own.columns ??= [];
	return own as Omit<FieldData, 'value' | 'columns'> & { value: Row[]; columns: Column[] };
}

/** A row as it stood at one moment, to tell each person no more of it than they were shown. */
interface Seen {
	answers: Answers;
	t: Thing;
	f: Field;
	r: Fixed<Row>;
}

const seen = (table: Table, t: Thing, id: string, r: Fixed<Row>): Seen => {
	const now = table.tree.get(t.id);
	return { answers: table.answers, t: now, f: now.fields.find((f) => f.id === id)!, r };
};

function shows({ answers, t, f, r }: Seen, v: Viewer, c?: Fixed<Column>): boolean {
	return answers.shows(v, t, f) && (!c || answers.showsCell(v, t, f, c, r));
}

/** What a row is called, for someone who may not be shown its name. */
export function called(s: Seen, v: Viewer): Words {
	const c = nameColumn({ columns: columnsOf(s.f) as Column[] });
	const name = c && shows(s, v, c) ? rowName(s.answers, s.t, s.f, s.r).trim() : '';
	return name.length > 60 ? `${name.slice(0, 59)}…` : name || say('a row');
}

/** One line about a table for each who may read it, starting with whose it is. */
export function tell(
	table: Table,
	v: Viewer,
	t: Thing,
	line: (r: Viewer) => Words | undefined
): Result {
	const by = t.name === table.nameOf(v.id);
	return {
		log: table.tell(v, (r) => {
			const text = line(r);
			return text && (by ? text : say('{thing}: {text}', { thing: link(t), text }));
		})
	};
}

/** One line about a row, or about its cell `c` for those who are shown it before and after. */
const tellRow = (
	table: Table,
	v: Viewer,
	was: Seen,
	now: Seen,
	line: (row: Words, field: string) => Words,
	c?: Fixed<Column>
) =>
	tell(table, v, now.t, (r) =>
		[was, now].every((s) => shows(s, r, c)) ? line(called(was, r), labelOf(now.f)) : undefined
	);

/**
 * One line about all the rows that were added, and changed in these columns. Nobody is told of,
 * or can count, a row changed only where they are shown nothing.
 */
function tellRows(
	table: Table,
	v: Viewer,
	was: Omit<Seen, 'r'>,
	added: Row[],
	changed: ReadonlyMap<string, ReadonlySet<Fixed<Column>>>
): Result {
	const t = table.tree.get(was.t.id);
	const now = { answers: table.answers, t, f: t.fields.find((x) => x.id === was.f.id)! };
	const rows = new Map(rowsOf(now.f).map((r) => [r.id, r]));
	const edited = rowsOf(was.f).filter((r) => changed.has(r.id));
	const on = (s: Omit<Seen, 'r'>, c: Fixed<Column>, r: Fixed<Row>) =>
		s.answers.onCell(s.t, s.f, c, r) === true;
	const open = edited.filter((r) =>
		[...changed.get(r.id)!].some((c) => on(was, c, r) && on(now, c, rows.get(r.id)!))
	);
	const field = labelOf(now.f);
	const some = (s: Omit<Seen, 'r'>, list: readonly Fixed<Row>[], to: Viewer) =>
		list.length === 1 ? called({ ...s, r: list[0] }, to) : say('{n} rows', { n: list.length });
	return tell(table, v, t, (r) => {
		if (!now.answers.shows(r, t, now.f)) return undefined;
		const saw = was.answers.shows(r, was.t, was.f);
		const theirs = table.tree.edits(r, t) ? edited : saw ? open : [];
		const a = added.length && say('{row} added to {field}', { row: some(now, added, r), field });
		const b =
			theirs.length && say('{row} changed in {field}', { row: some(was, theirs, r), field });
		return a && b ? say('{a}; {b}', { a, b }) : a || b || undefined;
	});
}

/** A line on how a table is set up. A column with a condition is news to its editors alone. */
function tellSet(
	table: Table,
	v: Viewer,
	t: Thing,
	was: Field,
	text: Words | ((r: Viewer) => Words),
	secret = false
) {
	const { answers } = table;
	const to = (r: Viewer) => (typeof text === 'function' ? text(r) : text);
	const now = table.tree.get(t.id);
	const f = now.fields.find((x) => x.id === was.id)!;
	return tell(table, v, now, (r) =>
		(secret ? table.tree.edits(r, now) : answers.shows(r, now, f)) ? to(r) : undefined
	);
}

const asTyped = (v: Cell): string =>
	Array.isArray(v)
		? typeof v[0] === 'boolean'
			? `${v.filter(Boolean).length}/${v.length}`
			: v.join(', ')
		: typeof v === 'object'
			? `${v.cur}/${v.max}`
			: String(v);

/** Makes each cell what its column's new kind can read of it, and leaves alone what it can't. */
function recastCells(rows: Row[], was: Fixed<Column>, now: Column, at: Typing): void {
	for (const r of rows) {
		const v = held(r, was);
		if (v === undefined || now.kind === 'formula' || now.kind === 'button') continue;
		try {
			const f = { ...asField(r, now), value: blank(now.kind) } as Field;
			const { value } = KIND[now.kind as FieldKind].typed(f, asTyped(v), at);
			if (fits(now.kind, value)) r.cells[now.id] = value as Cell;
		} catch {
			// A word where a number goes: it stays, for when the kind is changed back.
		}
	}
	for (const r of rows) if (held(r, now) === undefined) Object.assign(r.cells, blankCells([now]));
}

/** What to call a row that is refused: the name typed for it, or it had, or its place in the list. */
function wordsFor({ answers, t, f, r }: Seen, cells: Filled['cells'], i: number): Words {
	const typed: unknown = cells[nameColumn({ columns: columnsOf(f) as Column[] })?.id ?? ''];
	const name = (typeof typed === 'string' && typed.trim()) || rowName(answers, t, f, r).trim();
	return name ? name.slice(0, 60) : say('row {n}', { n: i + 1 });
}

const refuseMore = (what: Words) => {
	throw new TableError(what);
};

function addRow(table: Table, v: Viewer, thing: Thing, was: Field, row: Row): Result {
	if (rowsOf(was).length >= MOST_ROWS)
		refuseMore(say('A table holds at most {n} rows.', { n: MOST_ROWS }));
	const f = editTable(table, thing, was);
	f.value.push(row);
	const now = seen(table, thing, was.id, row);
	return tellRow(table, v, now, now, (row, field) => say('{row} added to {field}', { row, field }));
}

/** Changes one row in place, and logs it by `line`. */
function editRow(
	table: Table,
	v: Viewer,
	thing: Thing,
	was: Field,
	row: Fixed<Row>,
	to: (r: Row) => void,
	line: (row: Words, field: string, r: Fixed<Row>) => Words,
	c?: Fixed<Column>
): Result {
	const before = seen(table, thing, was.id, row);
	const r = find(editTable(table, thing, was).value, row.id);
	to(r);
	if (JSON.stringify(r) === JSON.stringify(row)) return {};
	const now = seen(table, thing, was.id, r);
	return tellRow(table, v, before, now, (name, field) => line(name, field, r), c);
}

/** What the log says of a cell that changed. */
function cellLine(was: Fixed<Row>, c: Fixed<Column>, names: boolean) {
	const brief = (r: Fixed<Row>) => KIND[c.kind as FieldKind].brief?.(asField(r, c));
	return (row: Words, field: string, r: Fixed<Row>): Words => {
		const [a, b] = [brief(was), brief(r)];
		const now = held(r, c);
		if (names && typeof now === 'string') {
			const to = now.length > 60 ? `${now.slice(0, 59)}…` : now;
			return say('{field}: {was} is now {now}', { field, was: row, now: to });
		}
		const at = { field, row, column: c.name };
		return a === undefined || b === undefined || a === b
			? say('{field}: {row}: {column} changed', at)
			: say('{field}: {row}: {column} {was} → {now}', { ...at, was: a, now: b });
	};
}

/** Refuses a cell that is worked out, pressed, or held by its row's source. */
function typable(c: Fixed<Column>, src: Source | undefined): void {
	if (c.kind === 'formula' || c.kind === 'button')
		throw new TableError(say("{field} can't be typed into.", { field: c.name }));
	if (src && follows(src, c))
		throw new TableError(
			say('{column} follows the row it was taken from. Stop following it first.', {
				column: c.name
			})
		);
}

/** What a cell holds once this is typed into it. */
function typedCell(now: Field, text: string, at: Typing): Cell {
	// A blank number is no number, as it is in a sheet of cells.
	if (!text.trim() && now.kind === 'number') return '';
	const to = KIND[now.kind].typed(now, text, at);
	if (to.kind && to.kind !== now.kind)
		throw new TableError(say('{field} is a number: type 7, or -7.', { field: labelOf(now) }));
	return to.value as Cell;
}

function putCell(row: Row, c: Fixed<Column>, value: Cell, src: Source | undefined): void {
	// Blank is no cell at all, as nothing was ever typed there.
	if (value === '' || (Array.isArray(value) && !value.length)) delete row.cells[c.id];
	else row.cells[c.id] = value;
	// Typed over, the choice that brought its source's row is made no more. A link whose
	// source is gone would take this cell again if it came back.
	if (row.link && (!src || c.from)) delete row.link;
}

/** A cell to change, which its row's source must not hold. */
function cellOn(table: Table, v: Viewer, m: OnCell) {
	const [thing, f] = fieldOfKind(table, v, m, 'table');
	const r = find(rowsOf(f), m.row);
	const c = find(columnsOf(f), m.column);
	const src = r.link && sourcesOf(table.answers, thing)(r);
	typable(c, src);
	return { thing, f, r, c, src };
}

function setCell(
	table: Table,
	v: Viewer,
	m: OnCell,
	kind: Column['kind'] | undefined,
	value: (now: Field, thing: Thing) => unknown
): Result {
	const { thing, f, r, c, src } = cellOn(table, v, m);
	if (kind && c.kind !== kind) throw gone();
	const v_ = value(asField(r, c), thing) as Cell;
	const names = nameColumn({ columns: columnsOf(f) as Column[] })?.id === c.id;
	return editRow(
		table,
		v,
		thing,
		f,
		r,
		(row) => putCell(row, c, v_, src),
		cellLine(r, c, names),
		c
	);
}

/** The source of a table, or of one of its choice columns, while it can be read. */
function drawnOn(
	table: Table,
	t: Thing,
	from: string | undefined
): { stored: string; src: Source } {
	const src = from ? sourceFor(table.answers, t, from) : undefined;
	if (!src) throw new TableError(say("The table it draws on isn't there any more."));
	return { stored: from!, src };
}

/** A source as sent, once its sender may read it: '' for none. One that isn't there is gone. */
function sourceSent(table: Table, thing: Thing, f: Field, from: unknown): string | undefined {
	if (typeof from !== 'string') throw gone();
	if (!from) return undefined;
	const found = table.answers.source(thing, from);
	if (!found) throw gone();
	if (found[0].id === thing.id && found[1].id === f.id)
		throw new TableError(say("A table can't draw on itself."));
	return from;
}

function columnName(columns: readonly Fixed<Column>[], text: unknown, but?: string): string {
	const name = cleanLabel(text);
	if (/[[\]]/.test(name)) throw new TableError(say("A column's name can't hold a [ or a ]."));
	const same = columns.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
	if (same && same.id !== but)
		throw new TableError(say('There is a column {column} already.', { column: name }));
	return name;
}

const columnKind = (kind: unknown): ColumnKind => {
	const known = COLUMN_KINDS.find((k) => k === kind);
	if (!known) throw new TableError(say('There is no such kind of column.'));
	return known;
};

/** Changes how one column is, and logs that. Null when the change is one of looks alone. */
function editColumn(
	table: Table,
	v: Viewer,
	m: OnColumn,
	to: (c: Column, f: ReturnType<typeof editTable>, thing: Thing) => void,
	line: ((c: Column, was: Fixed<Column>) => Words | ((r: Viewer) => Words)) | null
): Result {
	const [thing, was] = fieldOfKind(table, v, m, 'table');
	const old = find(columnsOf(was), m.column);
	const f = editTable(table, thing, was);
	const c = find(f.columns, m.column);
	to(c, f, thing);
	if (!line || JSON.stringify(f) === JSON.stringify(was)) return {};
	return tellSet(table, v, thing, was, line(c, old), !!(c.showIf || old.showIf));
}

const changed = (field: Field) => (c: Fixed<Column>) =>
	say('{field}: {column} changed', { field: labelOf(field), column: c.name });

export const tables = {
	/** A new row at the end, called this when it is called anything. */
	addRow(table: Table, v: Viewer, m: On & { text: string }): Result {
		const [thing, f] = fieldOfKind(table, v, m, 'table');
		const row: Row = { id: newId(), cells: blankCells(columnsOf(f), rowsOf(f)) };
		const text = cleanText(m.text).trim();
		const c = nameColumn({ columns: columnsOf(f) as Column[] });
		if (text && c) {
			if (c.kind === 'formula' || c.kind === 'button')
				throw new TableError(say("{field} can't be typed into.", { field: c.name }));
			const to = KIND[c.kind].typed(asField(row, c), text, { table, v, thing });
			row.cells[c.id] = to.value as Cell;
		}
		return addRow(table, v, thing, f, row);
	},

	/** What its source, or a choice column's, has for these words, told to whoever may add one. */
	offers(table: Table, v: Viewer, m: On & { column?: string; text: string }): Result {
		const [thing, f] = fieldOfKind(table, v, m, 'table');
		const from = m.column === undefined ? f.from : find(columnsOf(f), m.column).from;
		const { src } = drawnOn(table, thing, from);
		const offers = offered(table.answers, v, thing, src, cleanText(m.text));
		return { reply: { t: 'offers', of: `${f.id} ${m.column ?? ''}`, offers } };
	},

	/** Adds a row of its source, which it follows. */
	takeRow(table: Table, v: Viewer, m: OnRow): Result {
		const [thing, f] = fieldOfKind(table, v, m, 'table');
		const { stored, src } = drawnOn(table, thing, f.from);
		return addRow(table, v, thing, f, taken(f, stored, src, find(src.rows, m.row)));
	},

	/** Picks a row of a choice column's source, which fills this row. */
	pickRow(table: Table, v: Viewer, m: OnCell & { take: string }): Result {
		const { thing, f, r, c } = cellOn(table, v, m);
		if (c.kind !== 'choice') throw gone();
		const { stored, src } = drawnOn(table, thing, c.from);
		const item = find(src.rows, m.take);
		const names = nameColumn({ columns: columnsOf(f) as Column[] })?.id === c.id;
		const to = (row: Row) => Object.assign(row, taken(f, stored, src, item, r));
		return editRow(table, v, thing, f, r, to, cellLine(r, c, names), c);
	},

	/** Its cells stay as they are, and are its own again. */
	unfollow(table: Table, v: Viewer, m: OnRow): Result {
		const [thing, f] = fieldOfKind(table, v, m, 'table');
		const r = find(rowsOf(f), m.row);
		const off = (row: Row) => {
			delete row.link;
		};
		return editRow(table, v, thing, f, r, off, (row, field) =>
			say('{row} in {field} stops following its source', { row, field })
		);
	},

	/** Text as typed: -7 takes seven off a number, 2/6 is two boxes ticked of six. */
	cell(table: Table, v: Viewer, m: OnCell & { text: string }): Result {
		const text = cleanText(m.text);
		return setCell(table, v, m, undefined, (now, thing) =>
			typedCell(now, text, { table, v, thing })
		);
	},

	/** Many rows as one change, each as if typed by hand after the last. One bad cell refuses all. */
	fillRows(table: Table, v: Viewer, m: On & { rows: Filled[] }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'table');
		const whole = (x: Filled) => !!x?.cells && typeof x.cells === 'object';
		if (!Array.isArray(m.rows) || !m.rows.every(whole)) throw gone();
		const more = m.rows.filter((x) => x.row === undefined).length;
		if (rowsOf(was).length + more > MOST_ROWS)
			refuseMore(say('A table holds at most {n} rows.', { n: MOST_ROWS }));
		const before = { answers: table.answers, t: thing, f: was };
		const source = sourcesOf(before.answers, thing);
		const f = editTable(table, thing, was);
		const rows = new Map(f.value.map((r) => [r.id, r]));
		const added: Row[] = [];
		const changed = new Map<string, Set<Fixed<Column>>>();
		m.rows.forEach(({ row, cells }, i) => {
			const isNew = row === undefined;
			const r: Row | undefined = isNew
				? { id: newId(), cells: blankCells(columnsOf(was), f.value) }
				: rows.get(row);
			if (!r) throw gone();
			for (const [id, text] of Object.entries(cells)) {
				const c = find(columnsOf(was), id);
				const { link } = r;
				const old = r.cells[id];
				try {
					const src = source(r);
					typable(c, src);
					putCell(r, c, typedCell(asField(r, c), cleanText(text), { table, v, thing }), src);
				} catch (e) {
					if (!(e instanceof TableError)) throw e;
					const at = { row: wordsFor({ ...before, r }, cells, i), column: c.name, why: e.said };
					throw new TableError(say('{row}, {column}: {why}', at));
				}
				if (isNew || (equal(old, r.cells[id]) && link === r.link)) continue;
				changed.set(r.id, (changed.get(r.id) ?? new Set()).add(c));
			}
			if (!isNew) return;
			f.value.push(r);
			added.push(r);
		});
		if (!added.length && !changed.size) return {};
		// Kept without what takes it back, it could never be undone.
		if (bytes(JSON.stringify(table.tree.step())) > LIMITS.row)
			throw new TableError(say('That is too much to change at once. Do it in parts.'));
		return tellRows(table, v, before, added, changed);
	},

	tickCell(table: Table, v: Viewer, m: OnCell & { box: number; on: boolean }): Result {
		return setCell(table, v, m, 'track', (now) => {
			const boxes = valueOf(now) as boolean[];
			if (!Number.isInteger(m.box) || !(m.box in boxes)) throw gone();
			return boxes.map((on, i) => (i === m.box ? !!m.on : on));
		});
	},

	tagCell(table: Table, v: Viewer, m: OnCell & { text: string }): Result {
		return setCell(table, v, m, 'tags', (now) => {
			const all = [...new Set([...(valueOf(now) as string[]), ...tagsIn(cleanText(m.text))])];
			cleanText(all.join());
			return all;
		});
	},

	untagCell(table: Table, v: Viewer, m: OnCell & { tag: string }): Result {
		return setCell(table, v, m, 'tags', (now) =>
			(valueOf(now) as string[]).filter((x) => x !== m.tag)
		);
	},

	moveRow(table: Table, v: Viewer, m: OnRow & { to: number }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'table');
		const r = find(rowsOf(was), m.row);
		const rest = rowsOf(was).filter((x) => x !== r);
		const to = placeIn(rest.length, m.to);
		if (rowsOf(was).indexOf(r) === to) return {};
		const f = editTable(table, thing, was);
		const [row] = f.value.splice(rowsOf(was).indexOf(r), 1);
		f.value.splice(to, 0, row);
		const now = seen(table, thing, was.id, row);
		return tellRow(table, v, now, now, (row, field) =>
			say('{row} moved in {field}', { row, field })
		);
	},

	removeRow(table: Table, v: Viewer, m: OnRow): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'table');
		const r = find(rowsOf(was), m.row);
		const before = seen(table, thing, was.id, r);
		const f = editTable(table, thing, was);
		f.value = f.value.filter((x) => x.id !== r.id);
		return tellRow(table, v, before, before, (row, field) =>
			say('{row} removed from {field}', { row, field })
		);
	},

	/** Gives a table without rows the columns of a ready one. */
	readyTable(table: Table, v: Viewer, m: On & { ready: string; names?: string[] }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'table');
		if (!Object.hasOwn(READY, m.ready)) throw gone();
		if (rowsOf(was).length)
			throw new TableError(say('{field} has rows already.', { field: labelOf(was) }));
		const f = editTable(table, thing, was);
		f.columns = READY[m.ready as keyof typeof READY](roomClock(table, v, thing), (text) =>
			sign(v, text)
		);
		// Its columns as the language of whoever made it calls them.
		f.columns.forEach((c, i) => {
			const others = f.columns!.filter((x) => x !== c);
			if (m.names?.[i] !== undefined) c.name = columnName(others, m.names[i]);
		});
		if (drawsUnread(table.answers, v, thing, was)) for (const c of f.columns) c.own = true;
		return tellSet(table, v, thing, was, say('{field} changed', { field: labelOf(was) }));
	},

	addColumn(table: Table, v: Viewer, m: On & { name: string; kind: ColumnKind }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'table');
		const kind = columnKind(m.kind);
		const all = columnsOf(was);
		if (all.length >= MOST_COLUMNS)
			refuseMore(say('A table has at most {n} columns.', { n: MOST_COLUMNS }));
		const labels = all.map((c) => ({ id: c.id, label: c.name }));
		const c = newColumn(columnName(all, uniqueLabel(cleanLabel(m.name), labels)), kind);
		if (drawsUnread(table.answers, v, thing, was)) c.own = true;
		const f = editTable(table, thing, was);
		if (f.cards) c.box = spot(f.columns, kind, f.box ? room(f as { box: Box }).w : 0);
		f.columns.push(c);
		for (const r of f.value) Object.assign(r.cells, blankCells([c]));
		const line = say('{field}: {column} added', { field: labelOf(was), column: c.name });
		return tellSet(table, v, thing, was, line);
	},

	renameColumn(table: Table, v: Viewer, m: OnColumn & { text: string }): Result {
		const [thing, f] = fieldOfKind(table, v, m, 'table');
		const name = columnName(columnsOf(f), m.text, m.column);
		const own = drawsUnread(table.answers, v, thing, f);
		return editColumn(
			table,
			v,
			m,
			(c) => {
				if (c.name === name) return;
				c.name = name;
				if (own) c.own = true;
				else delete c.own;
			},
			(c, was) =>
				say('{field}: {was} is now {now}', { field: labelOf(f), was: was.name, now: c.name })
		);
	},

	/** What each cell holds becomes what the new kind can read of it. */
	columnKind(table: Table, v: Viewer, m: OnColumn & { kind: ColumnKind }): Result {
		const [, f] = fieldOfKind(table, v, m, 'table');
		const kind = columnKind(m.kind);
		return editColumn(
			table,
			v,
			m,
			(c, t, thing) => {
				if (c.kind === kind) return;
				const was = { ...c };
				c.kind = kind;
				// A formula followed nothing until now, whoever named it.
				if (was.kind === 'formula' && drawsUnread(table.answers, v, thing, f)) c.own = true;
				if (kind === 'resource') c.bar = true;
				recastCells(t.value, was, c, { table, v, thing });
			},
			changed(f)
		);
	},

	/** How many boxes each row has, typed as a number is: 6, or +1. */
	columnBoxes(table: Table, v: Viewer, m: OnColumn & { text: string }): Result {
		const [, f] = fieldOfKind(table, v, m, 'table');
		const c = find(columnsOf(f), m.column);
		if (c.kind !== 'track') throw gone();
		const to = readNumber(cleanText(m.text), boxesIn(c, rowsOf(f)));
		if (!to) throw new TableError(say('Type how many boxes: 6, or +1.'));
		const length = Math.min(MOST_BOXES, Math.max(1, Math.round(to.n)));
		return editColumn(
			table,
			v,
			m,
			(c, t) => {
				for (const r of t.value) {
					const boxes = (held(r, c) ?? []) as boolean[];
					r.cells[c.id] = Array.from({ length }, (_, i) => boxes[i] ?? false);
				}
			},
			changed(f)
		);
	},

	/** What a choice column offers, one a line. */
	columnChoices(table: Table, v: Viewer, m: OnColumn & { text: string }): Result {
		const [, f] = fieldOfKind(table, v, m, 'table');
		const lines = cleanText(m.text).split(/\r?\n/);
		const choices = [...new Set(lines.map((s) => s.trim()).filter(Boolean))];
		return editColumn(
			table,
			v,
			m,
			(c) => {
				if (c.kind !== 'choice') throw gone();
				if (choices.length) c.choices = choices;
				else delete c.choices;
			},
			changed(f)
		);
	},

	/** What a formula column is worked out from, or the condition its cells are shown under. */
	columnFormula(
		table: Table,
		v: Viewer,
		m: OnColumn & { part: 'formula' | 'showIf'; text: string }
	): Result {
		const [thing, f] = fieldOfKind(table, v, m, 'table');
		const was = find(columnsOf(f), m.column);
		const { part } = m;
		if (part !== 'showIf' && !(part === 'formula' && was.kind === 'formula'))
			throw new TableError(say('{field} takes no formula.', { field: was.name }));
		const text = written(cleanText(m.text), { table, v, thing }, was[part], columnsOf(f));
		return editColumn(
			table,
			v,
			m,
			(c) => {
				if (text) c[part] = text;
				else delete c[part];
			},
			changed(f)
		);
	},

	moveColumn(table: Table, v: Viewer, m: OnColumn & { to: number }): Result {
		return editColumn(
			table,
			v,
			m,
			(c, f) => {
				const rest = f.columns.filter((x) => x !== c);
				rest.splice(placeIn(rest.length, m.to), 0, c);
				f.columns = rest;
			},
			null
		);
	},

	removeColumn(table: Table, v: Viewer, m: OnColumn): Result {
		return editColumn(
			table,
			v,
			m,
			(c, f) => {
				f.columns = f.columns.filter((x) => x !== c);
				for (const r of f.value) delete r.cells[c.id];
			},
			(c) => say('{column} removed', { column: c.name })
		);
	},

	/** Where a table's + takes rows from, a choice its list, or a tree its rows; blank for nowhere. */
	drawFrom(table: Table, v: Viewer, m: On & { column?: string; from: string }): Result {
		const [thing, was] = fieldOn(table, v, m.id, m.field);
		const list = (was.kind === 'choice' || was.kind === 'tree') && m.column === undefined;
		if (!list) fieldOfKind(table, v, m, 'table');
		const from = sourceSent(table, thing, was, m.from);
		const set = (o: { from?: string }) => {
			if (from) o.from = from;
			else delete o.from;
		};
		const { answers, tree } = table;
		const label = labelOf(was);
		/** Which table it is, for whoever may change this and read that; for others, that it changed. */
		const line = (what: string, changes: Words) => (r: Viewer) => {
			if (!tree.edits(r, thing)) return changes;
			if (!from) return say('{what} draws on no table any more', { what });
			const source = sourceName(answers, r, thing, from);
			return source ? say('{what} now draws on {source}', { what, source }) : changes;
		};
		if (m.column !== undefined)
			return editColumn(
				table,
				v,
				{ ...m, column: m.column },
				(c) => {
					if (c.kind !== 'choice') throw gone();
					set(c);
				},
				(c) => line(`${label}: ${c.name}`, changed(was)(c))
			);
		const f = list ? editField(table.tree.edit(thing), was.id) : editTable(table, thing, was);
		set(f);
		if (JSON.stringify(f) === JSON.stringify(was)) return {};
		return tellSet(
			table,
			v,
			thing,
			was,
			line(label, say('{field} changed', { field: label })),
			true
		);
	},

	/** Rows as cards, first laid out in rows as wide as its place. Only looks, so nothing is logged. */
	cards(table: Table, v: Viewer, m: On & { on: boolean }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'table');
		const f = editTable(table, thing, was);
		if (m.on) {
			f.cards = true;
			f.columns = lay(f.columns, f.box ? room(f as { box: Box }).w : 0);
		} else delete f.cards;
		return {};
	},

	/** Flips pages of whole rows instead of scrolling. */
	pages(table: Table, v: Viewer, m: On & { on: boolean }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'table');
		const f = editTable(table, thing, was);
		if (m.on) f.pages = true;
		else delete f.pages;
		return {};
	},

	/** Lays a column out on every card; without a box it leaves them. */
	cardPlace(
		table: Table,
		v: Viewer,
		m: OnColumn & { box?: Partial<Box> | null; hideLabel?: boolean }
	): Result {
		const { box } = m;
		return editColumn(
			table,
			v,
			m,
			(c, f) => {
				if (box === null) delete c.box;
				else if (box !== undefined) {
					const rest = f.columns.filter((x) => x !== c);
					const at = { ...(c.box ?? spot(rest, c.kind)), ...box } as Box;
					if (![at.x, at.y, at.w, at.h].every(Number.isFinite) || at.x < 0 || at.y < 0)
						throw new TableError(say('There is no such place.'));
					c.box = onSheet(at);
				}
				if (m.hideLabel === true) c.hideLabel = true;
				else if (m.hideLabel === false) delete c.hideLabel;
			},
			null
		);
	}
};
