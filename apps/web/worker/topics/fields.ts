import { blankOf, fieldOf, type Field, type FieldData, type FieldKind } from '../fields';
import { shownTo } from '../formulas';
import { KIND, PICKABLE } from '../kinds';
import { guess } from '../kinds/typed';
import { cleanLabel, cleanText, LIMITS, TableError } from '../limits';
import { say, type Words } from '../say';
import type { Result, Table } from '../table';
import { newId, type Thing, type ThingData, type Viewer } from '../tree';

/** The thing and its field, for whoever may change it. */
export function fieldOn(table: Table, v: Viewer, id: string, field: string): [Thing, Field] {
	const t = table.edited(v, id);
	const f = t.fields.find((x) => x.id === field);
	if (!f) throw new TableError(say('That is gone.'));
	return [t, f];
}

/** What a field is now, to change. */
export const editField = (t: ThingData, id: string): FieldData =>
	t.fields.find((f) => f.id === id)!;

/** Refuses a second field of the same name, whatever its capitals: {hp} must find one. */
export function freeLabel(t: Thing, label: unknown, but?: string): string {
	const clean = cleanLabel(label);
	const other = fieldOf(t, clean);
	if (other && other.id !== but)
		throw new TableError(say('{thing} has a {field} already.', { thing: t.name, field: clean }));
	return clean;
}

/**
 * A log line about what is inside a thing, for those who may look there. One with a {field}
 * goes only to those who are shown that field, and who were before if `saw` tells.
 */
export function inside(
	table: Table,
	v: Viewer,
	t: Thing,
	text: Words,
	saw: (r: Viewer) => boolean = () => true
): Result {
	const label = typeof text === 'object' ? text.v?.field : undefined;
	const sees = shownTo(table, t, typeof label === 'string' ? fieldOf(t, label) : undefined);
	// Bob changing Bob needs saying once.
	const line =
		t.name === table.nameOf(v.id) ? text : say('{thing}: {text}', { thing: t.name, text });
	return { log: table.tell(v, (r) => (sees(r) && saw(r) ? line : undefined)) };
}

/** Changes a field, and logs what it was and is. */
export function change(
	table: Table,
	v: Viewer,
	thing: Thing,
	was: Field,
	to: Partial<FieldData>
): Result {
	const saw = shownTo(table, thing, was);
	const t = table.tree.edit(thing);
	const f = Object.assign(editField(t, was.id), to);
	if (JSON.stringify(f) === JSON.stringify(was)) return {};
	const a = KIND[was.kind].brief?.(was);
	const b = KIND[f.kind].brief?.(f);
	return inside(
		table,
		v,
		t,
		a === undefined || b === undefined || a === b
			? say('{field} changed', { field: f.label })
			: say('{field} {was} → {now}', { field: f.label, was: a, now: b }),
		saw
	);
}

export function pickable(kind: unknown): FieldKind {
	const known = PICKABLE.find((k) => k === kind);
	if (!known) throw new TableError(say('There is no such kind of field.'));
	return known;
}

export const fields = {
	/** Text as typed: -7 takes seven off a number. */
	field(table: Table, v: Viewer, m: { id: string; field: string; text: string }): Result {
		const [thing, f] = fieldOn(table, v, m.id, m.field);
		const to = KIND[f.kind].typed(f, cleanText(m.text), { table, v, thing });
		return change(table, v, thing, f, to);
	},

	/** Without a kind, what is typed tells it. */
	addField(
		table: Table,
		v: Viewer,
		m: { id: string; label: string; text: string; kind?: FieldKind }
	): Result {
		const thing = table.edited(v, m.id);
		const label = freeLabel(thing, m.label);
		if (thing.fields.length >= LIMITS.fields)
			throw new TableError(say('A thing holds at most {n} fields.', { n: LIMITS.fields }));
		const text = cleanText(m.text);
		const f: FieldData = { id: newId(), label, ...guess(label, text) };
		if (m.kind !== undefined) {
			f.kind = pickable(m.kind);
			f.value = blankOf(f.kind);
			const { start } = KIND[f.kind];
			const first = text.trim() && KIND[f.kind].first?.(text);
			if (start) Object.assign(f, start(text));
			else if (first) f.value = first;
			else if (text.trim()) Object.assign(f, KIND[f.kind].typed(f, text, { table, v, thing }));
		} else if (f.kind === 'text' && /^\s*=/.test(text))
			Object.assign(f, { kind: 'formula' }, KIND.formula.typed(f, text, { table, v, thing }));
		const t = table.tree.edit(thing);
		t.fields.push(f);
		const now = KIND[f.kind].brief?.(f);
		return inside(
			table,
			v,
			t,
			now === undefined
				? say('{field} added', { field: label })
				: say('{field} {now}', { field: label, now })
		);
	},

	removeField(table: Table, v: Viewer, m: { id: string; field: string }): Result {
		const [thing, f] = fieldOn(table, v, m.id, m.field);
		const saw = shownTo(table, thing, f);
		const t = table.tree.edit(thing);
		t.fields = t.fields.filter((x) => x.id !== f.id);
		const line = say('{thing} has no {field} any more', { thing: t.name, field: f.label });
		return { log: table.tell(v, (r) => (saw(r) ? line : undefined)) };
	}
};
