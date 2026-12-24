// The table as the engine knows a room: each thing a character, each clock field a clock.
// Formulas, rules and old files are the engine's, and this is the one place that translates.
import type { Character, Clock, Column, Doc, Field as EngineField, Row } from 'engine/doc';
import { defaultSize } from 'engine/layout';
import { apply, type Op } from 'engine/sync';
import { SETTINGS, valueOf, engineKind, type Field, type Fixed } from './fields';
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
 * rule hears it as `<its id>!`, and a clock is no field that a line could set.
 */
export function asPlay(things: Thing[]): Doc {
	const doc = asDoc(things);
	things.forEach((t, i) => {
		const c = doc.characters[i];
		const clocks = new Set(t.fields.filter((f) => f.kind === 'clock').map((f) => f.id));
		c.fields = c.fields.filter((f) => !clocks.has(f.id));
		c.values = structuredClone(c.values);
		if (t.kind === 'move')
			c.fields.push({ ...engineField(BUTTON, c.tabs), label: t.name, kind: 'button' });
	});
	return doc;
}
const BUTTON: Field = { id: '', label: '', kind: 'text', value: '' };

/** Does to the tree what an op of the engine's did to the doc made of it. */
export function onTree(tree: Tree, op: Op): void {
	const clock = op.p[0] === 'clocks';
	const [id, field, rest] = clock ? [...op.p[1].split('!'), []] : [op.p[1], op.p[3], op.p.slice(4)];
	const f = tree.edit(tree.get(id as string)).fields.find((x) => x.id === field)!;
	// The engine reads what is left over from another kind as blank.
	f.value = valueOf(f as Field) as typeof f.value;
	apply(f, { ...op, p: ['value', ...rest] } as Op);
	// A row follows its list's source by the rights of whoever set that.
	const row =
		f.kind === 'table' && rest.length === 1 && (f.value as Row[]).find((r) => r.id === rest[0]);
	if (row && row.link && f.from && signed(f.from).text === row.link.table) row.link.table = f.from;
}

/** What someone's step did to a value, as an op of the engine's. */
export function engineOp(op: Op, tree: Tree): Op | undefined {
	const [root, id, , field, part, ...rest] = op.p;
	if (root !== 'things' || part !== 'value') return undefined;
	const clock = tree.find(id)?.fields.find((f) => f.id === field)?.kind === 'clock';
	const p = clock
		? ['clocks', clockId({ id }, { id: field }), 'now']
		: ['characters', id, 'values', field, ...rest];
	return { ...op, p };
}
