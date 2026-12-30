// Claude names things as people do, never by id. A name that fits two is refused with both.
import { nameColumn, type Column, type Row } from 'engine/doc';
import { plainName } from 'engine/markdown';
import { itemText } from 'engine/source';
import type {
	RoomView,
	ViewColumn,
	ViewField,
	ViewRow,
	ViewThing
} from '../../web/worker/protocol';
import { EVENTS } from '../../web/worker/given';
import { Refused } from './bridge';

const LISTED = 30;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** A name that holds line breaks would read as more lines of a list. */
export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const named = (all: string[]) =>
	all.slice(0, LISTED).join(', ') + (all.length > LISTED ? ` and ${all.length - LISTED} more` : '');

export const columnsOf = (f: ViewField) => (f.columns ?? []) as readonly ViewColumn[];
export const rowsOf = (f: ViewField) =>
	(Array.isArray(f.value) ? f.value : []) as readonly ViewRow[];
export const roomOf = (v: RoomView) => v.things.find((t) => t.id === v.room)!;

/** What holds it, the room first and left out. */
function holders(v: RoomView, t: ViewThing): ViewThing[] {
	const up = v.things.find((x) => x.id === t.parent);
	return up && up.id !== v.room ? [...holders(v, up), up] : [];
}
export const pathOf = (v: RoomView, t: ViewThing) =>
	[...holders(v, t), t].map((x) => x.name).join('/');

/** A name as it must be written to mean this one thing. */
export function callIt(v: RoomView, t: ViewThing): string {
	const alike = (by: (x: ViewThing) => string) =>
		v.things.filter((x) => same(by(x), by(t))).length > 1;
	if (!alike((x) => x.name)) return t.name;
	return alike((x) => pathOf(v, x)) ? `id:${t.id}` : pathOf(v, t);
}

export function thing(v: RoomView, name: string): ViewThing {
	const pick = (all: ViewThing[]) => {
		if (all.length < 2) return all[0];
		const those = named(all.map((t) => callIt(v, t)));
		throw new Refused(`${all.length} things are called ${name}. Say which: ${those}.`);
	};
	const id = /^id:(\w+)$/.exec(name.trim())?.[1];
	const byPath = (t: ViewThing) => {
		const parts = name.split('/');
		const up = [...holders(v, t), t].map((x) => x.name);
		// Its own name last, and before it any of what holds it, in order.
		if (parts.length < 2 || !same(parts.at(-1)!, t.name)) return false;
		let at = 0;
		for (const part of parts.slice(0, -1)) {
			while (at < up.length - 1 && !same(up[at], part)) at++;
			if (at++ >= up.length - 1) return false;
		}
		return true;
	};
	const found =
		(id && v.things.find((t) => t.id === id)) ||
		pick(v.things.filter((t) => same(t.name, name))) ||
		(same(name, 'room') && roomOf(v)) ||
		pick(v.things.filter(byPath));
	if (found) return found;
	throw new Refused(
		`There is nothing called ${name} here. There are: ${named(v.things.map((t) => callIt(v, t)))}.`
	);
}

export function field(v: RoomView, t: ViewThing, label: string): ViewField {
	if (!t.inside) throw new Refused(`${callIt(v, t)} is closed to this person.`);
	const found = t.fields.find((f) => same(f.label, label) || same(plainName(f.label), label));
	if (found) return found;
	const those = t.fields.length ? `It has: ${named(t.fields.map((f) => f.label))}` : 'It has none';
	throw new Refused(`${callIt(v, t)} has no field ${label}. ${those}.`);
}

export function table(v: RoomView, t: ViewThing, label: string): ViewField {
	const f = field(v, t, label);
	if (f.kind !== 'table') throw new Refused(`${label} is no table but of the kind ${f.kind}.`);
	return f;
}

/** The table a tree is sent as drawing, if it is there to read. */
export function drawnBy(v: RoomView, from: string | undefined): ViewField | undefined {
	const [id, field] = from?.split('!') ?? [];
	return v.things.find((t) => t.id === id)?.fields.find((f) => f.id === field);
}

export function column(f: ViewField, name: string): ViewColumn {
	const found = columnsOf(f).find((c) => same(c.name, name));
	if (found) return found;
	throw new Refused(
		`${f.label} has no column ${name}. It has: ${named(columnsOf(f).map((c) => c.name))}.`
	);
}

/** What a row is called, by the same column as in the room. */
export function rowName(f: ViewField, r: ViewRow): string {
	const c = nameColumn({ columns: columnsOf(f) as Column[] });
	return c ? oneLine(itemText({ id: '', name: '', columns: [c], rows: [] }, r as Row).title) : '';
}

/** By its number as `read` shows it, from 1, or by its name. */
export function row(f: ViewField, which: unknown): ViewRow {
	const rows = rowsOf(f);
	const n = typeof which === 'number' ? which : /^\d+$/.test(String(which)) ? Number(which) : NaN;
	if (rows[n - 1]) return rows[n - 1];
	const found = rows.filter((r) => same(rowName(f, r), String(which)));
	if (found.length === 1) return found[0];
	throw new Refused(
		found.length
			? `${found.length} rows of ${f.label} are called ${which}. Say its number.`
			: `${f.label} has no row ${which}. It has ${rows.length || 'none'}${rows.length ? `: ${named(rows.map((r, i) => `${i + 1} ${rowName(f, r)}`.trim()))}` : ''}.`
	);
}

/** `Thing!Rest` as its two parts; without the first it is of the thing `on`. */
export function split(v: RoomView, on: ViewThing, name: string): [ViewThing, string] {
	const at = name.indexOf('!');
	if (at < 0) return [on, name];
	return [thing(v, name.slice(0, at).replace(/^\[(.*)\]$/, '$1')), name.slice(at + 1)];
}

/** What a rule hears, as the room writes it down. */
export function cause(
	v: RoomView,
	on: ViewThing,
	when: Record<string, unknown>
): { press: string } | { tick: string } {
	const [[key, name] = [], more] = Object.entries(when).filter(([, x]) => x !== undefined);
	if (typeof name !== 'string' || more)
		throw new Refused(
			'A rule hears one thing: clock, press, marked, arrives or arrives_within, with its name.'
		);
	if (key === 'clock') {
		const [t, label] = split(v, on, name);
		// Without a thing's name it is the room's clock, unless this one has its own.
		const own = name.includes('!') || t.fields.some((f) => same(f.label, label));
		const at = own ? t : roomOf(v);
		const f = field(v, at, label);
		if (f.kind !== 'clock') throw new Refused(`${label} is no clock.`);
		return { tick: `${at.id}!${f.id}` };
	}
	if (key === 'press') {
		const [t, rest] = split(v, on, name);
		const [, label, col] = /^(.+)\[(.+)\]$/.exec(rest) ?? [];
		if (label) {
			const c = column(table(v, t, label), col);
			if (c.kind !== 'button') throw new Refused(`${rest} is no button column.`);
			return { press: `${t.id}!${c.id}` };
		}
		const move = thing(v, name);
		if (move.kind !== 'move')
			throw new Refused(`${name} is no Move, and a button is written Table[Column].`);
		return { press: `${move.id}!` };
	}
	const event = { marked: EVENTS.mark, arrives: EVENTS.go, arrives_within: EVENTS.within }[key!];
	if (!event) throw new Refused(`A rule can't hear ${key}.`);
	const scene = thing(v, name);
	if (scene.kind !== 'scene') throw new Refused(`${name} is no scene.`);
	return { press: `${scene.id}!${event}` };
}
