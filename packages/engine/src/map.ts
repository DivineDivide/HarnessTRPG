// A map field: the rows of its `from` table as a tree, drawn left to right by depth. Each
// placed row has an entry in the field's `parents`, '' for a root; a row with none waits
// unplaced. The field's value is the current row's id. `lay` is the drawing alone, which a
// scene uses for the scenes inside it.

import { nameColumn, type Doc, type Field, type Row } from './doc';
import { sourceOf, type Source } from './source';

/** One drawn: its column (depth) and its line in the drawing, in row heights. */
export type Laid = { id: string; parent: string | null; depth: number; line: number };

export type Spot = Omit<Laid, 'id'> & { row: Row; name: string };

export type Tree = { spots: Spot[]; unplaced: { row: Row; name: string }[]; lines: number };

export const mapSource = (doc: Doc, f: Pick<Field, 'from'>): Source | undefined =>
	sourceOf(doc, f.from);

export function nameIn(src: Source, row: Row): string {
	const key = nameColumn(src);
	const v = key && row.cells[key.id];
	return v === undefined || v === '' ? '' : String(v);
}

/**
 * The parent each placed one hangs from. One whose parent is gone, unplaced, or would
 * make a loop is a root, so a deleted row never hides its children.
 */
function parentsIn(ids: string[], parents: Record<string, string>): Map<string, string | null> {
	const placed = new Set(ids.filter((id) => id in parents));
	const up = new Map<string, string | null>();
	for (const id of placed) {
		const p = parents[id];
		up.set(id, p && placed.has(p) ? p : null);
	}
	for (const id of placed) {
		// Only a loop's own member is cut: a row hanging from one keeps its parent.
		const seen = new Set<string>();
		for (let p = up.get(id); p && !seen.has(p); p = up.get(p) ?? null) {
			if (p === id) {
				up.set(id, null);
				break;
			}
			seen.add(p);
		}
	}
	return up;
}

/** Leaves take a line each, in the order given; a parent sits level with its middle child. */
export function lay(
	ids: string[],
	parents: Record<string, string>
): { spots: Laid[]; lines: number } {
	const up = parentsIn(ids, parents);
	const kids = new Map<string | null, string[]>();
	for (const [id, p] of up) kids.set(p, [...(kids.get(p) ?? []), id]);
	const spots: Laid[] = [];
	let next = 0;
	const place = (id: string, depth: number): number => {
		const spot: Laid = { id, parent: up.get(id)!, depth, line: 0 };
		spots.push(spot);
		const below = (kids.get(id) ?? []).map((k) => place(k, depth + 1));
		spot.line = below.length ? (below[0] + below[below.length - 1]) / 2 : next++;
		return spot.line;
	};
	for (const id of kids.get(null) ?? []) place(id, 0);
	return { spots, lines: next };
}

/** The rows of a table as `lay` draws them. */
export function treeOf(src: Source, parents: Record<string, string> = {}): Tree {
	const rows = new Map(src.rows.map((r) => [r.id, r]));
	const { spots, lines } = lay([...rows.keys()], parents);
	const unplaced = src.rows
		.filter((r) => !(r.id in parents))
		.map((row) => ({ row, name: nameIn(src, row) }));
	return {
		spots: spots.map(({ id, ...at }) => {
			const row = rows.get(id)!;
			return { row, name: nameIn(src, row), ...at };
		}),
		unplaced,
		lines
	};
}

/** Whether `child` may hang from `parent` (null for a root): never from itself or below itself. */
export function canHang(
	parents: Record<string, string>,
	child: string,
	parent: string | null
): boolean {
	const seen = new Set<string>();
	for (let p = parent; p && !seen.has(p); p = parents[p] || null) {
		if (p === child) return false;
		seen.add(p);
	}
	return true;
}

/** The rows from a root down to `id`, which a press's mark follows. */
export function pathTo(tree: Tree, id: string): Set<string> {
	const by = new Map(tree.spots.map((s) => [s.row.id, s]));
	const path = new Set<string>();
	for (let s = by.get(id); s; s = s.parent ? by.get(s.parent) : undefined) path.add(s.row.id);
	return path;
}
