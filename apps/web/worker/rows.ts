// A table field's rows: what each reader is sent of their cells, and rows drawn from another
// table, which follow it. How cells are filled from a source is the engine's.
import { nameColumn, type Character, type Column, type Row } from 'engine/doc';
import { isErr, show } from 'engine/formula';
import { choose, follow, fromSource, itemText, rowFrom, type Source } from 'engine/source';
import { get, type Op } from 'engine/sync';
import { labelOf, valueOf, type Field, type Fixed } from './fields';
import { WHY, type Answers } from './formulas';
import { blankCells, held } from './kinds/table';
import { rulesView } from './play';
import type { ViewColumn, ViewRow } from './protocol';
import { signed, unsigned } from './sheet';
import type { Table } from './table';
import { newId, type Thing, type ThingData, type Viewer } from './tree';

export const rowsOf = (f: Field) => valueOf(f) as readonly Fixed<Row>[];
export const columnsOf = (f: Field): readonly Fixed<Column>[] => f.columns ?? [];

/** The columns with their sources by id alone, as the engine compares them. */
const plain = (f: Field) => columnsOf(f).map(unsigned);

/**
 * The table a stored source names, if whoever set it may still read it. A cell its condition
 * hides is blank in it, so taking a row never tells what the source itself keeps back.
 */
export function sourceFor(answers: Answers, t: Thing, stored: string): Source | undefined {
	const found = answers.source(t, stored);
	if (!found) return undefined;
	const [from, f] = found;
	const columns = columnsOf(f).filter((c) => c.kind !== 'button');
	const rows = rowsOf(f).map((r) => {
		const cells = columns.flatMap((c) => {
			const v = answers.onCell(from, f, c, r) === true ? held(r, c) : undefined;
			return v === undefined ? [] : [[c.id, v]];
		});
		return { id: r.id, cells: Object.fromEntries(cells) } as Row;
	});
	const id = signed(stored).text;
	return { id, name: `${from.name}: ${labelOf(f)}`, columns: columns as Column[], rows };
}

/** What each table's rows are called, worked out once however many choices offer them. */
const namesIn = new WeakMap<Answers, Map<string, readonly string[]>>();

/** What a choice offers when it isn't typed lines: a table's rows by name, else a formula's. */
export function optionsOf(answers: Answers, t: Thing, f: Field): readonly string[] {
	if (!f.from) return answers.options(t, f);
	if (!answers.source(t, f.from)) return [];
	if (!namesIn.has(answers)) namesIn.set(answers, new Map());
	const known = namesIn.get(answers)!;
	const { text: id } = signed(f.from);
	let names = known.get(id);
	if (!names) {
		const src = sourceFor(answers, t, f.from)!;
		const key = nameColumn(src);
		const named = { ...src, columns: key ? [key] : [] };
		const all = src.rows.map((r) => itemText(named, r).title.trim());
		known.set(id, (names = [...new Set(all.filter(Boolean))]));
	}
	return names;
}

const reads = (answers: Answers, v: Viewer, t: Thing, id: string) => {
	const [thing, field] = id.split('!');
	return v.gm || answers.reads(v, t, thing, field);
};

/** What the table a stored source names is called, for someone who may read it. */
export function sourceName(answers: Answers, v: Viewer, t: Thing, stored: string) {
	const found = answers.source(t, stored);
	if (!found || !reads(answers, v, t, signed(stored).text)) return undefined;
	return `${found[0].name}: ${labelOf(found[1])}`;
}

/**
 * Whether a table's rows are, or may be, another's that this person may not read. A column they
 * name then keeps its cells to itself, or a guessed name would tell what that table holds.
 */
export const drawsUnread = (answers: Answers, v: Viewer, t: Thing, f: Field): boolean =>
	[f.from, ...columnsOf(f).map((c) => c.from), ...rowsOf(f).map((r) => r.link?.table)].some(
		(from) => from && !reads(answers, v, t, signed(from).text)
	);

/** How many matches a search shows; past them it says how many more there are. */
export const MOST_OFFERS = 50;

export interface Offer {
	row: string;
	name: string;
	/** Its other cells, only for whoever may read the source. */
	rest?: string;
}

/** The source's rows that hold these words. To one who may not read it they are names only. */
export function offered(answers: Answers, v: Viewer, t: Thing, src: Source, text: string) {
	const key = nameColumn(src);
	const open = reads(answers, v, t, src.id);
	const words = text.trim().toLowerCase();
	const named = { ...src, columns: key ? [key] : [] };
	const others = { ...src, columns: src.columns.filter((c) => c !== key) };
	const all = src.rows.flatMap((r): Offer[] => {
		const name = itemText(named, r).title;
		const { title, rest } = itemText(others, r);
		const more = open ? [title, rest].filter(Boolean).join(' · ') : '';
		const fits = `${name} ${more}`.toLowerCase().includes(words);
		return name && fits ? [{ row: r.id, name, ...(more && { rest: more }) }] : [];
	});
	return { rows: all.slice(0, MOST_OFFERS), more: Math.max(0, all.length - MOST_OFFERS) };
}

/** `item` as a new row, or with `over` chosen for that row, following `stored`. */
export function taken(f: Field, stored: string, src: Source, item: Row, over?: Fixed<Row>): Row {
	const columns = plain(f);
	const { cells } = over ? choose(src, item, over as Row, columns) : rowFrom(src, item, columns);
	return {
		id: over?.id ?? newId(),
		cells: {
			...(!over &&
				blankCells(
					columns.filter((c) => !fromSource(src, c)),
					rowsOf(f)
				)),
			...cells
		},
		link: { table: stored, row: item.id }
	};
}

/** Finds each row's source, reading every source once. */
export function sourcesOf(answers: Answers, t: Thing) {
	const known = new Map<string, Source | undefined>();
	return (r: Fixed<Row>): Source | undefined => {
		if (!r.link) return undefined;
		const { table, row } = r.link;
		if (!known.has(table)) known.set(table, sourceFor(answers, t, table));
		const src = known.get(table);
		return src?.rows.some((x) => x.id === row) ? src : undefined;
	};
}

/** The same for rows of many things, since a step may hold thousands of cells. */
function sourcesIn({ answers }: Table) {
	const known = new Map<string, ReturnType<typeof sourcesOf>>();
	return (t: Thing, r: Fixed<Row>): Source | undefined => {
		if (!known.has(t.id)) known.set(t.id, sourcesOf(answers, t));
		return known.get(t.id)!(r);
	};
}

/** Whether the row's cell in this column is its source's to change. A choice can be made again. */
export const follows = (src: Source, c: Fixed<Column>) => {
	const own = unsigned(c);
	return own.from !== src.id && fromSource(src, own);
};

/**
 * What this person is sent of a table's columns and rows. `known` leaves out of a setting what
 * it names that they may not know of.
 */
export function tableView(
	table: Table,
	v: Viewer,
	t: Thing,
	f: Field,
	edit: boolean,
	known: <O>(o: O) => O
) {
	const { answers } = table;
	const columns = columnsOf(f).filter((c) => edit || c.kind !== 'button');
	const source = sourcesOf(answers, t);
	const seen = new Set<string>();
	const broken = new Map<string, string>();
	const value = rowsOf(f).map((r): ViewRow => {
		const out: ViewRow = { id: r.id, cells: {} };
		const off: string[] = [];
		for (const c of columns) {
			if (c.kind === 'button') {
				const { dead } = table.buttons.does(v, t, false, c.id, { table: f.id, row: r });
				if (dead) (out.dead ??= {})[c.id] = dead;
				continue;
			}
			const on = answers.onCell(t, f, c, r);
			if (isErr(on)) broken.set(c.id, WHY[on.err]);
			if (on !== true && !edit) continue;
			if (on !== true) off.push(c.id);
			seen.add(c.id);
			const answer = answers.cell(t, f, c, r);
			const held_ = c.kind === 'formula' ? show(answer) : held(r, c);
			if (held_ !== undefined) out.cells[c.id] = held_;
			if (isErr(answer)) (out.why ??= {})[c.id] = WHY[answer.err];
		}
		if (off.length) out.off = off;
		const src = edit && source(r);
		if (src) {
			out.follows = columns.filter((c) => follows(src, c)).map((c) => c.id);
			// Its id is for whoever may read that table, so that a copied row still follows it.
			if (reads(answers, v, t, src.id)) out.link = { table: src.id, row: r.link!.row };
		}
		return out;
	});
	return {
		value,
		columns: columns
			// One that no row shows them would tell by its name alone.
			.filter((c) => edit || !c.showIf || seen.has(c.id))
			.map(({ formula, showIf, from, rules, own, ...c }): ViewColumn => {
				if (!edit) return c as ViewColumn;
				const why = broken.get(c.id);
				return {
					...(c as ViewColumn),
					...(formula && { formula: answers.text(v, t, formula) }),
					...(showIf && { showIf: answers.text(v, t, showIf) }),
					...(from && { from: known(signed(from).text) }),
					...(rules && { rules: rulesView(table, v, t, rules) as Column['rules'] }),
					...(own && { own }),
					...(why && { offWhy: why })
				};
			})
	};
}

const linked = (f: Field) => f.kind === 'table' && rowsOf(f).some((r) => r.link);

/**
 * The tables with rows that follow others, as the engine follows them. Each source stands beside
 * its follower and apart from itself, as it is only what that follower may take of it.
 */
function followers(table: Table) {
	const { answers, tree } = table;
	const characters: Character[] = [];
	const put = (id: string, f: { id: string }, columns: Column[], rows: Row[]) => {
		let c = characters.find((x) => x.id === id);
		if (!c) characters.push((c = { id, name: '', tabs: [], fields: [], values: {} }));
		c.fields.push({ id: f.id, label: '', kind: 'table', columns } as Character['fields'][0]);
		c.values[f.id] = rows;
	};
	const from = new Set<string>();
	for (const t of tree.all()) {
		const source = sourcesOf(answers, t);
		const at = new Map<Source, string>();
		for (const f of t.fields.filter(linked)) {
			const rows = rowsOf(f).map((r): Row => {
				const cells = { ...r.cells } as Row['cells'];
				const src = source(r);
				if (!src) return { id: r.id, cells };
				if (!at.has(src)) {
					at.set(src, `source ${from.size} ${at.size} ${t.id}`);
					put(at.get(src)!, { id: 'rows' }, src.columns, src.rows);
					from.add(src.id);
				}
				return { id: r.id, cells, link: { table: `${at.get(src)}!rows`, row: r.link!.row } };
			});
			const named = new Map([...at].map(([src, id]) => [src.id, `${id}!rows`]));
			const columns = plain(f).map((c) => ({ ...c, from: named.get(c.from ?? '') }));
			put(t.id, f, columns, rows);
		}
	}
	return { characters, from };
}

/** A chain of tables, each drawing on the next, is followed this far in one change. */
const MOST_ROUNDS = 10;

/**
 * Gives every row that follows another its source's cells. It is no part of anyone's change:
 * taking that back brings the source's old cells here in the same way. A row whose source is
 * gone keeps its cells and its link, so that it follows again if the source comes back.
 */
export function keepUp(table: Table): void {
	const { tree } = table;
	if (!tree.all().some((t) => t.fields.some(linked))) return;
	for (let round = 0; round < MOST_ROUNDS; round++) {
		const { characters, from } = followers(table);
		const ops: Op[] = [];
		follow({ version: 3, clocks: [], templates: [], characters }, (op) => ops.push(op));
		for (const op of ops) {
			const [, id, , field, row, , column] = op.p;
			const f = tree.edit(tree.get(id)).fields.find((x) => x.id === field)!;
			const r = (f.value as Row[]).find((x) => x.id === row)!;
			if (op.k === 'set') r.cells[column] = op.v as Row['cells'][string];
			else delete r.cells[column];
		}
		// Only a source that changed itself, or a condition that may read what did, has more to tell.
		const more = [...from].some((id) => {
			const [thing, field] = id.split('!');
			const f = tree.find(thing)?.fields.find((x) => x.id === field);
			const changed = ops.some((op) => op.p[1] === thing && op.p[3] === field);
			return changed || (ops.length > 0 && !!f?.columns?.some((c) => c.showIf));
		});
		if (!more) return;
	}
}

/**
 * What someone did, with the cells that only followed a source since as they are now: those
 * nobody typed, so they are no reason to refuse taking it back.
 */
export function caughtUp(table: Table, things: Record<string, ThingData>, ops: Op[]): Op[] {
	const source = sourcesIn(table);
	return ops.map((op) => {
		const [root, id, , field, part, row, , column] = op.p;
		if (root !== 'things' || part !== 'value' || op.k === 'order') return op;
		const t = things[id] as Thing | undefined;
		const f = t?.fields.find((x) => x.id === field);
		if (!t || f?.kind !== 'table') return op;
		const now = get({ things }, op.p.slice(0, 6)) as Row | undefined;
		const src = now?.link && row && source(t, now);
		if (!src) return op;
		const own = columnsOf(f).filter((c) => fromSource(src, unsigned(c)));
		if (op.p.length === 6 && op.k === 'set') {
			const { cells, ...rest } = op.v as Row;
			const mine = Object.entries(cells).filter(([k]) => !own.some((c) => c.id === k));
			const its = own.flatMap((c) => (c.id in now.cells ? [[c.id, now.cells[c.id]]] : []));
			return { ...op, v: { ...rest, cells: Object.fromEntries([...mine, ...its]) } };
		}
		if (op.p.length !== 8 || !own.some((c) => c.id === column)) return op;
		const v = now.cells[column];
		return v === undefined ? { k: 'del', p: op.p } : { k: 'set', p: op.p, v };
	});
}

/**
 * A step without the cells that only followed a source amid it: nobody typed those, and they may
 * be on a thing its maker can't change. A row that began or ceased to follow keeps all of its own.
 */
export function typedIn(table: Table, ops: Op[]): Op[] {
	const row = (p: Op['p']) => p.slice(0, 6).join(' ');
	const source = sourcesIn(table);
	const relinked = new Set(ops.filter(({ p }) => p[6] === 'link').map(({ p }) => row(p)));
	return ops.filter(({ p }) => {
		if (p.length !== 8 || p[4] !== 'value' || relinked.has(row(p))) return true;
		const t = table.tree.find(p[1]);
		const f = t?.fields.find((x) => x.id === p[3]);
		if (!t || f?.kind !== 'table') return true;
		const now = rowsOf(f).find((r) => r.id === p[5]);
		const src = now?.link && source(t, now);
		const c = columnsOf(f).find((x) => x.id === p[7]);
		return !(src && c && fromSource(src, unsigned(c)));
	});
}

/** What a row is called: its name column's cell, as text. */
export function rowName(answers: Answers, t: Thing, f: Field, r: Fixed<Row>): string {
	const c = nameColumn({ columns: columnsOf(f) as Column[] });
	if (!c) return '';
	if (c.kind === 'formula') return show(answers.cell(t, f, c, r));
	return itemText({ id: '', name: '', columns: [c], rows: [] }, r as Row).title;
}
