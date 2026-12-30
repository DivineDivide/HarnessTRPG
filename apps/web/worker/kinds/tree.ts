// A tree draws the rows of its `from` table, each where its `parents` say, with one of them picked.
// Nothing on it names that table, so whatever tells of its rows asks here who may read them there.
import { nameColumn, type Column, type Row } from 'engine/doc';
import { show } from 'engine/formula';
import { treeOf } from 'engine/map';
import { itemText, type Source } from 'engine/source';
import type { KindRules } from '.';
import { valueOf, type Field, type FieldData, type Fixed } from '../fields';
import type { Answers } from '../formulas';
import { sign, signed } from '../sheet';
import type { Thing, Viewer } from '../tree';
import { untyped } from './untyped';

/** A table and the thing it is on. */
export type TableAt = [Thing, Field];

export const rowsIn = ([, table]: TableAt) => valueOf(table) as readonly Fixed<Row>[];
const nameIn = ([, table]: TableAt) => nameColumn({ columns: (table.columns ?? []) as Column[] });

/** The table a tree draws, while whoever set it may read it and all of these people are shown it. */
export function tableOf(
	answers: Answers,
	t: Thing,
	f: Field,
	who: readonly Viewer[]
): TableAt | undefined {
	const at = f.from ? answers.source(t, f.from) : undefined;
	return at && who.every((v) => answers.shows(v, ...at)) ? at : undefined;
}

/**
 * What a row is called, unless one of these people isn't shown that. The same as `rowName` in
 * `rows.ts`, which loads every kind and so can't be loaded by one.
 */
function called(answers: Answers, at: TableAt, r: Fixed<Row>, who: readonly Viewer[]) {
	const c = nameIn(at);
	if (!c) return '';
	if (!who.every((v) => answers.showsCell(v, ...at, c, r))) return undefined;
	if (c.kind === 'formula') return show(answers.cell(...at, c, r));
	return itemText({ id: '', name: '', columns: [c], rows: [] }, r as Row).title;
}

/** What the picked row is called, blank for none, if all of these people may read that. */
export function picked(answers: Answers, t: Thing, f: Field, who: readonly Viewer[]) {
	const at = tableOf(answers, t, f, who);
	if (!at) return undefined;
	const r = rowsIn(at).find((x) => x.id === f.value);
	return r ? called(answers, at, r, who) : '';
}

/** The tree as the engine draws it, by the names this reader is shown. */
export function drawn(answers: Answers, v: Viewer, at: TableAt, f: Field) {
	const c = nameIn(at);
	const rows = rowsIn(at).map((r): Row => {
		const name = called(answers, at, r, [v]);
		return { id: r.id, cells: c && name ? { [c.id]: name } : {} };
	});
	const src: Source = { id: '', name: '', columns: c ? [c] : [], rows };
	const { spots, unplaced } = treeOf(src, f.parents);
	return {
		parents: Object.fromEntries(spots.map((s) => [s.row.id, s.parent ?? ''])),
		nodes: spots.map(({ row, name, parent }) => ({ id: row.id, name, parent })),
		loose: unplaced.map(({ row, name }) => ({ id: row.id, name }))
	};
}

/**
 * What this person is sent of a tree's rows, and its table, which is no secret to one who may read
 * it: without that, a file of theirs would hold a tree of nothing.
 */
export function treeView(answers: Answers, v: Viewer, t: Thing, f: Field, edit: boolean) {
	const at = tableOf(answers, t, f, [v]);
	if (!at) return { value: '' };
	const { loose, ...tree } = drawn(answers, v, at, f);
	const value = rowsIn(at).some((r) => r.id === f.value) ? f.value : '';
	return { ...tree, ...(edit && { loose }), value, from: signed(f.from!).text };
}

/**
 * Leaves of a tree what another kind may show. A row's id is nobody's text. Its table is from now
 * on by the rights of whoever changed it: a choice or a table offers rows by name even to one who
 * may not read them, which whoever set it for a tree did not mean.
 */
export function leaveTree(answers: Answers, v: Viewer, t: Thing, was: Field, f: FieldData): void {
	const at = tableOf(answers, t, was, []);
	const id = String(was.value);
	if (Object.hasOwn(was.parents ?? {}, id) || (at && rowsIn(at).some((r) => r.id === id)))
		f.value = '';
	if (f.from && !v.gm) f.from = sign(v, signed(f.from).text);
}

export const tree: KindRules = {
	...untyped,
	/** Players hear a GM's roll too, and the GM may not know that it draws on a hidden table. */
	fill: (f, { table: { answers }, v, thing }) =>
		picked(answers, thing, f, v.gm ? answers.lookers(thing) : [v]) ?? ''
};
