// Where the rows of a tree hang. An agent lists them in any order; the room takes one at a time,
// each below a row that is on the tree by then.
import type { Column, Row } from 'engine/doc';
import { lay } from 'engine/map';
import { itemText, nameColumn } from 'engine/source';
import type { ViewField, ViewRow } from '../../web/worker/protocol';
import { Refused } from './bridge';
import { columnsOf, oneLine, row, rowsOf } from './find';

/** Each row on the tree with the one it hangs from, blank for a root. */
export type Hung = Record<string, string>;

/** Where a list puts a row that is to leave the tree. */
export const OFF = 'off';

export const hungNow = (f: ViewField): Hung =>
	Object.fromEntries((f.nodes ?? []).map((n) => [n.id, n.parent ?? '']));

/**
 * Where all hangs once this list is done; what it leaves out stays, but for a row whose own is
 * taken off, which is then a root as in the room. A mistake is refused before the room hears of it.
 */
export function hung(table: ViewField, now: Hung, list: readonly Record<string, unknown>[]): Hung {
	const c = nameColumn({ columns: columnsOf(table) as Column[] });
	// As the tree names its rows, which may be by another column than `edit_table` goes by.
	const called = (r: ViewRow) =>
		c ? oneLine(itemText({ id: '', name: '', columns: [c], rows: [] }, r as Row).title) : '';
	const names = new Map(rowsOf(table).map((r, i) => [r.id, called(r) || `row ${i + 1}`]));
	const name = (id: string) => names.get(id) ?? 'a row';
	const to = { ...now };
	const listed = new Set<string>();
	for (const { row: which, below } of list) {
		const { id } = row(table, which, called);
		if (listed.has(id))
			throw new Refused(`${name(id)} is in the list twice. Say once where it hangs.`);
		listed.add(id);
		if (typeof below !== 'string' && typeof below !== 'number')
			throw new Refused(`${name(id)} needs below: a row, "" for a root, or "${OFF}".`);
		const up = String(below).trim();
		if (up.toLowerCase() === OFF) delete to[id];
		else to[id] = up && row(table, up, called).id;
	}
	for (const [id, up] of Object.entries(to)) {
		if (!up || Object.hasOwn(to, up)) continue;
		if (listed.has(id))
			throw new Refused(
				`${name(id)} can't hang below ${name(up)}, which is off the tree. Say in the list where ${name(up)} hangs too.`
			);
		to[id] = '';
	}
	for (const id of Object.keys(to)) {
		const way = [id];
		for (let up = to[id]; up; up = to[up]) {
			const at = way.indexOf(up);
			way.push(up);
			if (at >= 0)
				throw new Refused(
					`${way.slice(at).map(name).join(' below ')} is a loop: hang one of them somewhere else, or say "" to make it a root.`
				);
		}
	}
	return to;
}

/**
 * What to send next on the way from one to the other; nothing once it is so. Rows come off first,
 * as that moves what hung from them.
 */
export function moves(now: Hung, to: Hung): { row: string; parent: string | null }[] {
	const off = Object.keys(now).filter((id) => !Object.hasOwn(to, id));
	if (off.length) return off.map((row) => ({ row, parent: null }));
	return lay(Object.keys(to), to).spots.flatMap(({ id }) =>
		now[id] === to[id] ? [] : [{ row: id, parent: to[id] }]
	);
}
