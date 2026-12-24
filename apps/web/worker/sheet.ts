// The table as the engine knows a room: each thing a character, each clock field a clock.
// Formulas, rules and old files are the engine's, and this is the one place that translates.
import type { Character, Clock, Column, Doc, Field as EngineField } from 'engine/doc';
import { defaultSize } from 'engine/layout';
import { SETTINGS, valueOf, engineKind, type Field, type Fixed } from './fields';
import { GM, type Thing, type Viewer } from './tree';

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
