// A room's edits travel as ops on paths of ids, never array positions, so two people
// changing different fields of one character touch different data. The room applies
// changes in the order they arrive, and that order alone settles who wins the rest.

export type Path = string[];
export type Op =
	| { k: 'set'; p: Path; v: unknown }
	| { k: 'del'; p: Path }
	| { k: 'order'; p: Path; ids: string[] };
export type Change = { id: string; ops: Op[] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** A list of things with ids, addressed by id. An empty list counts. */
const isKeyed = (v: unknown): v is { id: string }[] =>
	Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string');

/** Deep equality over JSON, where a property set to undefined counts as absent. */
export function equal(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (Array.isArray(a) || Array.isArray(b)) {
		return (
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length &&
			a.every((x, i) => equal(x, b[i]))
		);
	}
	if (!isObj(a) || !isObj(b)) return false;
	const ka = Object.keys(a).filter((k) => a[k] !== undefined);
	const kb = Object.keys(b).filter((k) => b[k] !== undefined);
	return ka.length === kb.length && ka.every((k) => equal(a[k], b[k]));
}

/** The ops that turn `a` into `b`. Lists of things with ids are diffed item by item. */
export function diff(a: unknown, b: unknown, p: Path = [], out: Op[] = []): Op[] {
	if (a !== b) compare(a, b, [...p], out);
	return out;
}

/** `at` is one path, walked down and back up: a copy at every value took most of the time. */
function compare(a: unknown, b: unknown, at: Path, out: Op[]): void {
	if (isObj(a) && isObj(b)) {
		for (const k of Object.keys(a)) {
			if (a[k] !== undefined && b[k] === undefined) out.push({ k: 'del', p: [...at, k] });
		}
		for (const k of Object.keys(b)) {
			if (a[k] === b[k] || b[k] === undefined) continue;
			at.push(k);
			if (a[k] === undefined) out.push({ k: 'set', p: [...at], v: b[k] });
			else compare(a[k], b[k], at, out);
			at.pop();
		}
	} else if (isKeyed(a) && isKeyed(b)) {
		const each = (was: unknown, x: { id: string }) => {
			if (was === x) return;
			at.push(x.id);
			if (was) compare(was, x, at, out);
			else out.push({ k: 'set', p: [...at], v: x });
			at.pop();
		};
		// Most lists keep their items where they were, and nothing need be looked up.
		if (a.length === b.length && a.every((x, i) => x.id === b[i].id))
			return b.forEach((x, i) => each(a[i], x));
		const before = new Map(a.map((x) => [x.id, x]));
		const after = new Set(b.map((x) => x.id));
		for (const x of a) if (!after.has(x.id)) out.push({ k: 'del', p: [...at, x.id] });
		for (const x of b) each(before.get(x.id), x);
		// Applying those keeps the survivors in place and appends the newcomers, so the
		// order is named only when that is not where they belong.
		const kept = [...a.filter((x) => after.has(x.id)), ...b.filter((x) => !before.has(x.id))];
		if (kept.length !== b.length || kept.some((x, i) => x.id !== b[i].id))
			out.push({ k: 'order', p: [...at], ids: b.map((x) => x.id) });
	} else if (!equal(a, b)) {
		out.push({ k: 'set', p: [...at], v: b });
	}
}

export function get(root: unknown, p: Path): unknown {
	let at = root;
	for (const k of p) {
		if (Array.isArray(at)) at = at.find((x) => isObj(x) && x.id === k);
		else if (isObj(at)) at = at[k];
		else return undefined;
	}
	return at;
}

/** Applies `op` in place. Returns false, changing nothing, when what it addresses is gone. */
export function apply(root: unknown, op: Op): boolean {
	if (op.k === 'order') {
		const list = get(root, op.p);
		if (!isKeyed(list)) return false;
		const rank = new Map(op.ids.map((id, i) => [id, i]));
		// Items the order does not name were added meanwhile, and go after the rest.
		const rest = op.ids.length;
		const sorted = [...list].sort((x, y) => (rank.get(x.id) ?? rest) - (rank.get(y.id) ?? rest));
		list.splice(0, list.length, ...sorted);
		return true;
	}
	if (!op.p.length) return false;
	const parent = get(root, op.p.slice(0, -1));
	const key = op.p[op.p.length - 1];
	if (Array.isArray(parent)) {
		if (!isKeyed(parent)) return false;
		const i = parent.findIndex((x) => x.id === key);
		if (op.k === 'del') {
			if (i < 0) return false;
			parent.splice(i, 1);
		} else if (!isObj(op.v) || op.v.id !== key) {
			return false;
		} else if (i < 0) {
			parent.push(structuredClone(op.v) as { id: string });
		} else {
			parent[i] = structuredClone(op.v) as { id: string };
		}
		return true;
	}
	if (!isObj(parent)) return false;
	// An item is stored and addressed by its id, so rewriting it would orphan the room's row.
	if (key === 'id' && Array.isArray(get(root, op.p.slice(0, -2)))) return false;
	if (op.k === 'del') delete parent[key];
	else parent[key] = structuredClone(op.v);
	return true;
}

/** Whether `root` still shows what `op` did. */
export function holds(root: unknown, op: Op): boolean {
	const at = get(root, op.p);
	if (op.k === 'del') return at === undefined;
	if (op.k === 'set') return equal(at, op.v);
	if (!isKeyed(at)) return false;
	const now = at.map((x) => x.id).filter((id) => op.ids.includes(id));
	return equal(
		now,
		op.ids.filter((id) => now.includes(id))
	);
}

// A set and the del that undoes it share a path, so they pair up; orders pair separately.
const pairKey = (op: Op) => `${op.k === 'order' ? 'o' : 's'}${JSON.stringify(op.p)}`;

/**
 * The ops of `to` that take back `from`, leaving out every path someone else has changed
 * since, so an undo never clobbers another person's edit.
 */
export function revert(root: unknown, from: Op[], to: Op[]): Op[] {
	const stale = new Set(from.filter((op) => !holds(root, op)).map(pairKey));
	return to.filter((op) => !stale.has(pairKey(op)));
}

// The log is not here: only the room writes it.
const ROOTS = ['clocks', 'templates', 'characters'];
const UNSAFE = ['__proto__', 'prototype', 'constructor'];

/**
 * Checks a change sent by a client. A set or del addresses something inside a top-level
 * list, never the list itself, so each lands in exactly one stored row.
 */
export function isChange(v: unknown): v is Change {
	if (!isObj(v) || typeof v.id !== 'string' || !Array.isArray(v.ops)) return false;
	return v.ops.every(
		(op) =>
			isObj(op) &&
			Array.isArray(op.p) &&
			op.p.every((k) => typeof k === 'string' && !UNSAFE.includes(k)) &&
			ROOTS.includes(op.p[0]) &&
			(op.k === 'order'
				? Array.isArray(op.ids) && op.ids.every((id) => typeof id === 'string')
				: (op.k === 'set' || op.k === 'del') && op.p.length >= 2)
	);
}
