// The table as the engine knows a room: each thing a character, each clock field a clock.
// Formulas, rules and old files are the engine's, and this is the one place that translates.
import type { Character, Clock, Doc, Field as EngineField } from 'engine/doc';
import { defaultSize } from 'engine/layout';
import { SETTINGS, valueOf, engineKind, type Field } from './fields';
import type { Thing } from './tree';

const TAB = { id: 'main', name: 'Main' };

function engineField(f: Field, tabs: Character['tabs']): EngineField {
	const kind = engineKind(f.kind);
	// The engine writes a bar taken away as none at all.
	const set = SETTINGS.filter((k) => k in f && f[k] !== false);
	const settings = Object.fromEntries(set.map((k) => [k, f[k]]));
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
