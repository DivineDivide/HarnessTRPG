// Puts a list from a file into a table. The file wins: a row is known by its first column, and
// only the cells that differ are sent, so that loading a file again changes nothing.
import { tagsIn } from 'engine/doc';
import { MOST_ROWS } from '../../web/worker/kinds/table';
import { LIMITS } from '../../web/worker/limits';
import type { RoomView, ViewColumn, ViewField, ViewThing } from '../../web/worker/protocol';
import { Refused, type Edit } from './bridge';
import { isBlank, readList, type Entry, type List } from './file';
import * as find from './find';
import { valueText } from './show';

const TOLD = 20;
const NUMBER = /^[-−+]?\d+(\.\d+)?$/;
/** Written so, it is a number and no name or code such as 007. */
const PLAIN = /^[-−]?(0|[1-9]\d*)(\.\d+)?$/;
const OF_MAX = /^([-−]?\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?$/;

const key = (s: string) => find.oneLine(s).toLowerCase();
const toNumber = (s: string) => Number(s.replace('−', '-'));
const brief = (s: string) =>
	find.oneLine(s).length > 60 ? `${find.oneLine(s).slice(0, 59)}…` : find.oneLine(s);

/** The players who may read what is on this thing, as a GM is sent it; '' is one yet to join. */
export function readers(v: RoomView, t: ViewThing): string[] {
	const opens = (who: string, x: ViewThing): boolean => {
		const up = v.things.find((y) => y.id === x.parent);
		if (up) {
			if (x.seen && x.seen !== 'all' && !x.seen.includes(who)) return false;
			if (!(x.ownerSet && x.owner === who) && !opens(who, up)) return false;
		}
		return x.owner === who || !x.open || x.open === 'all' || x.open.includes(who);
	};
	return [...v.people.filter((p) => !p.gm).map((p) => p.id), ''].filter((who) => opens(who, t));
}

function keepSecret(v: RoomView, t: ViewThing): void {
	const who = readers(v, t);
	if (!who.length) return;
	const names = who.includes('')
		? 'Players'
		: who.map((id) => v.people.find((p) => p.id === id)!.name).join(', ');
	throw new Refused(
		`${names} can see what is on ${find.callIt(v, t)}. If the list is secret, ask the person to hide ${t.name} first, under "Seen by" in its detail on the page; a thing that is only in the draft must be applied before that. If they say that players may read the list, load it with players_may_see.`
	);
}

/** A cell of the file as plain text. */
function plain(v: unknown, wrong: (why: string) => Refused): string {
	if (v === null) return '';
	if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) return v.join(', ');
	if (typeof v === 'object') throw wrong('takes no such value.');
	return String(v);
}

/**
 * What to type into a cell, one after the other, for it to hold what the file says; nothing when
 * it does already. `none` is for a blank where the room keeps no blank.
 */
function typed(c: ViewColumn, v: unknown, now: unknown, wrong: (why: string) => Refused) {
	if (c.kind === 'formula')
		throw wrong('is worked out by the room. Take that column out of the file.');
	if (c.kind === 'button') throw wrong('is a button. Take that column out of the file.');
	if (c.kind === 'resource' && typeof v === 'object' && v && 'cur' in v) {
		const { cur, max = cur } = v as { cur: unknown; max?: unknown };
		v = `${cur}/${max}`;
	}
	const text = plain(v, wrong);
	const says = text.trim();
	switch (c.kind) {
		case 'number': {
			if (!says) return typeof now === 'number' ? [''] : [];
			if (!NUMBER.test(says)) throw wrong(`takes a number, not “${brief(says)}”.`);
			const n = toNumber(says);
			if (n === now) return [];
			// Typed over a number, -7 takes seven off, so that one goes first.
			return n < 0 && typeof now === 'number' ? ['', String(n)] : [String(n)];
		}
		case 'resource': {
			if (!says) return 'none';
			const [, a, b = a] = OF_MAX.exec(says) ?? [];
			if (!a) throw wrong(`takes a number, or two such as 7/10, not “${brief(says)}”.`);
			const [cur, max] = [toNumber(a), Math.max(0, toNumber(b))];
			const was = now as { cur?: number; max?: number } | undefined;
			return was?.cur === cur && was.max === max ? [] : [`${cur}/${max}`];
		}
		case 'track': {
			if (!says) return 'none';
			const [, a, b] = OF_MAX.exec(says) ?? [];
			if (!a || toNumber(a) < 0)
				throw wrong(`takes how many boxes are ticked, such as 2/6, not “${brief(says)}”.`);
			const was = (Array.isArray(now) ? now : []) as boolean[];
			const same =
				(b === undefined || toNumber(b) === was.length) &&
				was.every((on, i) => on === i < toNumber(a));
			return was.length && same ? [] : [says];
		}
		case 'tags': {
			const [to, was] = [[...new Set(tagsIn(text))], Array.isArray(now) ? now : []];
			return to.join() === was.join() ? [] : [to.join(', ')];
		}
		default: {
			if (text.length > LIMITS.text) throw wrong(`takes at most ${LIMITS.text} letters.`);
			const to = c.kind === 'image' ? says : text;
			return to === String(now ?? '') ? [] : [to];
		}
	}
}

/** What kind of column holds all that the file has for it. */
function kindFor(list: List, name: string): 'text' | 'number' | 'resource' | 'tags' {
	const all = list.entries.flatMap(({ cells }) =>
		cells.has(name) && !isBlank(cells.get(name)) ? [cells.get(name)] : []
	);
	if (!all.length || name === list.columns[0]) return 'text';
	if (all.every((v) => typeof v === 'number' || (typeof v === 'string' && PLAIN.test(v.trim()))))
		return 'number';
	if (all.every((v) => Array.isArray(v))) return 'tags';
	return all.every((v) => typeof v === 'object' && 'cur' in v!) ? 'resource' : 'text';
}

/** Each entry by its name, which no two may share. */
function named(list: List): Map<string, Entry & { name: string }> {
	const first = list.columns[0];
	const out = new Map<string, Entry & { name: string }>();
	for (const entry of list.entries) {
		const cell = entry.cells.get(first);
		const name = find.oneLine(
			plain(cell ?? null, (why) => new Refused(`${entry.at}: ${first} ${why}`))
		);
		if (!name)
			throw new Refused(
				`${entry.at} has nothing under ${first}, the first column, which names it.`
			);
		const twin = out.get(key(name));
		if (twin) throw new Refused(`${name} is in the file twice: ${twin.at} and ${entry.at}.`);
		out.set(key(name), { ...entry, name });
	}
	return out;
}

export interface Loading {
	file: string;
	thing: string;
	table: string;
	/** The person said that players may read the list. */
	open: boolean;
}

/** Loads the file into the draft, and gives lines on what it does there. */
export async function load(e: Edit, a: Loading): Promise<{ t: ViewThing; notes: string[] }> {
	const t = find.thing(e.view, a.thing);
	const now = (): ViewField =>
		find.table(
			e.view,
			e.view.things.find((x) => x.id === t.id)!,
			a.table
		);
	const label = now().label;
	const mine = e.view.me.gm;
	if (mine && !a.open) keepSecret(e.view, t);

	const list = readList(a.file);
	if (list.entries.length > MOST_ROWS)
		throw new Refused(
			`The file has ${list.entries.length} rows, and a table holds at most ${MOST_ROWS}.`
		);
	const entries = named(list);
	const on = { id: t.id, field: now().id };
	const has = (name: string) => find.columnsOf(now()).find((c) => key(c.name) === key(name));
	const more = list.columns.filter((name) => !has(name));
	const long = more.find((name) => name.length > LIMITS.label);
	if (long)
		throw new Refused(`A column's name has at most ${LIMITS.label} letters: ${brief(long)}.`);
	await e.send(
		...more.map((name) => ({ t: 'addColumn' as const, ...on, name, kind: kindFor(list, name) }))
	);

	const columns = list.columns.map((name) => [name, has(name)!] as const);
	const [, names] = columns[0];
	const rows = find.rowsOf(now());
	const known = new Map<string, (typeof rows)[number][]>();
	for (const r of rows) {
		const name = key(String(r.cells[names.id] ?? ''));
		if (name) known.set(name, [...(known.get(name) ?? []), r]);
	}

	const fill: { row?: string; cells: Record<string, string> }[] = [];
	const [added, changed, kept, unlinked]: [string[], string[], Set<string>, Set<string>] = [
		[],
		[],
		new Set(),
		new Set()
	];
	for (const [id, { at, name, cells }] of entries) {
		const found = known.get(id) ?? [];
		if (found.length > 1)
			throw new Refused(
				`${label} has ${found.length} rows called ${name}, so it can't be told which one ${at} is. Rename or remove one.`
			);
		const [row] = found;
		const first: Record<string, string> = {};
		const then: Record<string, string> = {};
		const says: string[] = [];
		for (const [label, c] of columns) {
			if (!cells.has(label)) continue;
			const was = row?.cells[c.id];
			const wrong = (why: string) => new Refused(`${at}, ${name}: ${c.name} ${why}`);
			const to = typed(c, cells.get(label), was, wrong);
			if (to === 'none') kept.add(c.name);
			else if (to.length) {
				if (to.length > 1) first[c.id] = to[0];
				then[c.id] = to.at(-1)!;
				if (c.kind === 'choice' && c.from) unlinked.add(c.name);
				says.push(`${c.name} ${brief(valueText(c.kind, was))} → ${brief(to.at(-1)!) || '(empty)'}`);
			}
		}
		if (row && !says.length) continue;
		if (Object.keys(first).length) fill.push({ row: row.id, cells: first });
		fill.push({ ...(row && { row: row.id }), cells: then });
		if (row) changed.push(`${name}: ${says.join(', ')}`);
		else added.push(name);
	}
	if (fill.length) await e.send({ t: 'fillRows', ...on, rows: fill });

	const some = (all: string[], by: string) =>
		all.slice(0, TOLD).join(by) + (all.length > TOLD ? `${by}and ${all.length - TOLD} more` : '');
	const others = rows.filter((r) => !entries.has(key(String(r.cells[names.id] ?? '')))).length;
	return {
		t,
		notes: [
			`The file has ${entries.size} rows: ${added.length} new, ${changed.length} changed, ${entries.size - added.length - changed.length} as they were.`,
			added.length && `New: ${some(added, ', ')}`,
			changed.length && `Changed:\n  ${some(changed, '\n  ')}`,
			others && `${others} other rows of ${label} are not in the file, and stay.`,
			kept.size &&
				`Blank in the file and left as in the room, which has no blank for it: ${[...kept].join(', ')}.`,
			unlinked.size &&
				`Loaded as text only, though the column draws on another table: ${[...unlinked].join(', ')}. edit_table can link such a row to its source.`,
			mine && (a.open ? `Players may be able to read ${label}.` : `Players can't see ${label}.`)
		].filter((x): x is string => !!x)
	};
}
