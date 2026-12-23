import { fieldOf, type Field, type FieldData } from '../fields';
import { shownTo } from '../formulas';
import { KIND } from '../kinds';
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

export const fields = {
	/** Text as typed: -7 takes seven off a number. */
	field(table: Table, v: Viewer, m: { id: string; field: string; text: string }): Result {
		const [thing, was] = fieldOn(table, v, m.id, m.field);
		const saw = shownTo(table, thing, was);
		const to = KIND[was.kind].typed(was, cleanText(m.text), { table, v, thing });
		const t = table.tree.edit(thing);
		const f = editField(t, was.id);
		Object.assign(f, to);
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
	},

	addField(table: Table, v: Viewer, m: { id: string; label: string; text: string }): Result {
		const thing = table.edited(v, m.id);
		const label = freeLabel(thing, m.label);
		if (thing.fields.length >= LIMITS.fields)
			throw new TableError(say('A thing holds at most {n} fields.', { n: LIMITS.fields }));
		const f: FieldData = { id: newId(), label, ...guess(label, cleanText(m.text)) };
		if (f.kind === 'text' && /^\s*=/.test(m.text))
			Object.assign(f, { kind: 'formula' }, KIND.formula.typed(f, m.text, { table, v, thing }));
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
