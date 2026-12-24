// The table as the engine knows a room: each thing a character, each clock field a clock.
// Formulas, rules and old files are the engine's, and this is the one place that translates.
import type { Character, Clock, Column, Doc, Field as EngineField, Row } from 'engine/doc';
import { defaultSize } from 'engine/layout';
import { apply, type Op } from 'engine/sync';
import { SETTINGS, valueOf, engineKind, type Field, type Fixed } from './fields';
import { EVENTS, SQUARE } from './given';
import { GM, type Thing, type Tree, type Viewer } from './tree';

/**
 * A formula is stored behind whoever wrote it, as `{bob}10+@might`, since what it may read is
 * theirs. In one text with it: apart, an undo that brings back one without the other could put
 * the GM's name to what a player wrote. One from a file may have no name.
 */
const SIGNED = /^\{([^{}]*)\}/;

export const sign = (v: Viewer, text: string) => text && `{${v.gm ? GM : v.id}}${text}`;

export function signed(stored: string): { by?: string; text: string } {
	const m = SIGNED.exec(stored);
	return m ? { by: m[1], text: stored.slice(m[0].length) } : { text: stored };
}

/** A column as the engine reads it: who wrote its formulas, and who set its source, is ours. */
export function unsigned(c: Fixed<Column>): Column {
	const out = { ...c } as Column;
	for (const k of ['formula', 'showIf', 'from'] as const) if (c[k]) out[k] = signed(c[k]).text;
	return out;
}

const TAB = { id: 'main', name: 'Main' };

function engineField(f: Field, tabs: Character['tabs']): EngineField {
	const kind = engineKind(f.kind);
	// The engine writes a bar taken away as none at all.
	const set = SETTINGS.filter((k) => k in f && f[k] !== false);
	const settings = Object.fromEntries(set.map((k) => [k, f[k]]));
	for (const k of ['formula', 'showIf', 'from'] as const)
		if (typeof f[k] === 'string') settings[k] = signed(f[k]).text;
	if (f.columns) settings.columns = f.columns.map(unsigned);
	const tab = tabs.some((t) => t.id === f.tab) ? f.tab! : tabs[0].id;
	const box = f.box ?? { x: 0, y: 0, ...defaultSize(kind) };
	return { ...settings, id: f.id, label: f.label, kind, tab, box } as EngineField;
}

export function asCharacter(t: Thing): Character {
	const tabs = (t.tabs?.length ? t.tabs : [TAB]) as Character['tabs'];
	return {
		id: t.id,
		name: t.name,
		tabs,
		fields: t.fields.map((f) => engineField(f, tabs)),
		values: Object.fromEntries(t.fields.map((f) => [f.id, valueOf(f) as never]))
	};
}

/** The id a rule or formula knows a clock by, as `globalId` gives any field. */
export const clockId = (t: { id: string }, f: { id: string }) => `${t.id}!${f.id}`;

export function asDoc(things: Thing[]): Doc {
	const clocks: Clock[] = things.flatMap((t) =>
		t.fields
			.filter((f) => f.kind === 'clock')
			.map((f) => ({ id: clockId(t, f), name: f.label, now: valueOf(f) as number }))
	);
	return { version: 3, clocks, templates: [], characters: things.map(asCharacter) };
}

/**
 * The room as the engine plays it, to change: a Move is a button that is all of its thing, so a
 * rule hears it as `<its id>!`, a scene has one for each thing it sets off, a clock is no field
 * that a line could set, and a thing's square is two.
 */
export function asPlay(tree: Tree): Doc {
	const things = tree.all();
	const doc = asDoc(things);
	things.forEach((t, i) => {
		const c = doc.characters[i];
		const clocks = new Set(t.fields.filter((f) => f.kind === 'clock').map((f) => f.id));
		c.fields = c.fields.filter((f) => !clocks.has(f.id));
		c.values = structuredClone(c.values);
		const button = (id: string) =>
			c.fields.push({ ...engineField({ ...PLAIN, id }, c.tabs), label: t.name, kind: 'button' });
		if (t.kind === 'move') button('');
		if (t.kind === 'scene') for (const id of [EVENTS.mark, EVENTS.go]) button(id);
		if (t.kind === 'room') return;
		const at = tree.square(t);
		for (const [id, label] of [
			['_across', 'Across'],
			['_down', 'Down']
		] as const) {
			if (c.fields.some((f) => f.id === id)) continue;
			c.fields.push(engineField({ ...PLAIN, id, label, kind: 'number', value: 0 }, c.tabs));
			if (at) c.values[id] = at[SQUARE[id]] + 1;
		}
	});
	return doc;
}
const PLAIN: Field = { id: '', label: '', kind: 'text', value: '' };

/**
 * Does to the tree what an op of the engine's did to the doc made of it. Moved on a map, a thing
 * may come to stand short of where the op has it: that is given back.
 */
export function onTree(tree: Tree, op: Op): number | undefined {
	const clock = op.p[0] === 'clocks';
	const [id, field, rest] = clock ? [...op.p[1].split('!'), []] : [op.p[1], op.p[3], op.p.slice(4)];
	const t = tree.get(id as string);
	if (!t.fields.some((x) => x.id === field))
		return op.k === 'set'
			? tree.stand(t, SQUARE[field as keyof typeof SQUARE], (op.v as number) - 1) + 1
			: undefined;
	const f = tree.edit(t).fields.find((x) => x.id === field)!;
	// The engine reads what is left over from another kind as blank.
	f.value = valueOf(f as Field) as typeof f.value;
	apply(f, { ...op, p: ['value', ...rest] } as Op);
	// A row follows its list's source by the rights of whoever set that.
	const row =
		f.kind === 'table' && rest.length === 1 && (f.value as Row[]).find((r) => r.id === rest[0]);
	if (row && row.link && f.from && signed(f.from).text === row.link.table) row.link.table = f.from;
	return undefined;
}

/** What someone's step did to a value, as an op of the engine's. */
export function engineOp(op: Op, tree: Tree): Op | undefined {
	const [root, id, key, field, part, ...rest] = op.p;
	const along = Object.entries(SQUARE).find(([, x]) => x === key);
	if (root === 'things' && along && op.k === 'set')
		return { ...op, p: ['characters', id, 'values', along[0]], v: (op.v as number) + 1 };
	if (root !== 'things' || part !== 'value') return undefined;
	const clock = tree.find(id)?.fields.find((f) => f.id === field)?.kind === 'clock';
	const p = clock
		? ['clocks', clockId({ id }, { id: field }), 'now']
		: ['characters', id, 'values', field, ...rest];
	return { ...op, p };
}
