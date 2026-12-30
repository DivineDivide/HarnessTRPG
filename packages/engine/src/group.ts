// Fields copied together, from one character onto another or into another room, with their
// formulas and rules re-bound where they land.

import {
	globalId,
	newId,
	uniqueLabel,
	valueOf,
	type Character,
	type Clock,
	type Field,
	type Row,
	type Rule,
	type Value,
	type When
} from './doc';
import {
	FormulaError,
	compile,
	names,
	refText,
	render,
	rowNames,
	same,
	type Name,
	type Sheet
} from './formula';
import { loosen } from './bind';
import { SNAP, bounds, clamp } from './layout';
import { compileRule } from './rules';

/**
 * Fields with boxes measured from their top-left, their values if kept, and the names they
 * read outside themselves, by which those are looked up again where they land.
 */
export type Group = {
	fields: Field[];
	values?: Record<string, Value>;
	names: Name[];
	/** Whose they are, which a clip kept by an older page doesn't say. */
	sheet?: string;
};

// JSON, not structuredClone: these run inside `session.change`, on the live state's proxies.
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

const rulesOf = (f: Field) => [
	...(f.rules ?? []),
	...(f.columns ?? []).flatMap((c) => c.rules ?? [])
];
const texts = (f: Field) => [
	f.formula ?? '',
	f.showIf ?? '',
	...(f.columns ?? []).flatMap((c) => [c.formula ?? '', c.showIf ?? '']),
	...rulesOf(f).flatMap((r) => [r.if ?? '', ...r.then])
];
const whenId = (w: When) => ('press' in w ? w.press : w.tick);

const isRows = (v: Value): v is Row[] =>
	Array.isArray(v) && v.every((r) => typeof r === 'object' && 'cells' in r);

/**
 * Fields of `c` as a group to place elsewhere, boxes measured from the group's top-left.
 * `room` is every character, whose fields the group may read as `Name!Label`.
 */
export function lift(
	c: Character,
	clocks: Clock[],
	ids: string[],
	contents: boolean,
	room: Sheet['others'] = []
): Group {
	const picked = c.fields.filter((f) => ids.includes(f.id));
	const { x, y } = bounds(picked.map((f) => f.box));
	const said = picked.flatMap(texts);
	const heard = new Set(picked.flatMap(rulesOf).map((r) => whenId(r.when)));
	const outside = names({ ...c, clocks, others: room }).filter(
		(n) => !ids.includes(n.id) && (heard.has(n.id) || said.some((t) => t.includes(refText(n.id))))
	);
	return {
		sheet: c.id,
		fields: picked.map((f) => ({ ...clone(f), box: { ...f.box, x: f.box.x - x, y: f.box.y - y } })),
		...(contents && {
			values: Object.fromEntries(picked.map((f) => [f.id, clone(valueOf(c, f))]))
		}),
		names: outside.map(({ id, label, kind, columns, of }) => ({
			id,
			label,
			kind,
			...(of !== undefined && { of }),
			...(columns && { columns: columns.map(({ id, name, kind }) => ({ id, name, kind })) })
		}))
	};
}

/**
 * A group's fields for a character whose other fields are `others`, with the ids `ids`
 * gives and a label of their own there. References inside the group follow it; one outside
 * is looked up by label and shows an error until a field of that label is there.
 */
function make(
	g: Group,
	others: Field[],
	clocks: Clock[],
	ids: Map<string, string>,
	where: (f: Field) => Partial<Field>,
	room: Sheet['others'],
	self: string
): Field[] {
	const made: Field[] = [];
	for (const f of g.fields) {
		const label = uniqueLabel(f.label, [...others, ...made]);
		const columns = f.columns && clone(f.columns).map((k) => ({ ...k, id: ids.get(k.id)! }));
		made.push({ ...clone(f), id: ids.get(f.id)!, label, ...(columns && { columns }), ...where(f) });
	}
	// By the old ids and the new labels a text is read, and by the new ids it is written again.
	const from = [...g.names, ...g.fields.map((f, i) => ({ ...f, label: made[i].label }))];
	const to = names({ fields: [...others, ...made], values: {}, clocks, others: room, id: self });
	const again = (t: string, was: Name[], row: Name[]) => {
		const text = render(t, [...was, ...from]);
		try {
			return compile(text, [...row, ...to]);
		} catch (e) {
			if (!(e instanceof FormulaError)) throw e;
			return text;
		}
	};
	const whenFor = (w: When): When => {
		if ('press' in w && ids.has(w.press)) return { press: ids.get(w.press)! };
		const n = g.names.find((x) => x.id === whenId(w));
		if (!n) return w;
		if ('press' in w) {
			// Another character's button stays that character's, wherever the rule lands.
			const b = to.find(
				(x) =>
					x.kind === 'button' &&
					same(x.label, n.label) &&
					(n.of === undefined ? x.of === undefined : x.of !== undefined && same(x.of, n.of))
			);
			return b ? { press: b.id } : w;
		}
		const k = clocks.find((x) => x.id === w.tick) ?? clocks.find((x) => same(x.name, n.label));
		return k ? { tick: k.id } : w;
	};
	const rule = (r: Rule, was: Name[], row: Name[]): Rule => {
		const typed = {
			...r,
			...(r.if !== undefined && { if: render(r.if, [...was, ...from]) }),
			then: r.then.map((l) => render(l, [...was, ...from]))
		};
		return { ...compileRule(typed, [...row, ...to]), id: newId(), when: whenFor(r.when) };
	};
	made.forEach((f, i) => {
		if (f.formula) f.formula = again(f.formula, [], []);
		if (f.showIf) f.showIf = again(f.showIf, [], []);
		if (f.rules) f.rules = f.rules.map((r) => rule(r, [], []));
		const was = rowNames(g.fields[i]);
		const row = rowNames(f);
		for (const col of f.columns ?? []) {
			if (col.formula) col.formula = again(col.formula, was, row);
			if (col.showIf) col.showIf = again(col.showIf, was, row);
			if (col.rules) col.rules = col.rules.map((r) => rule(r, was, row));
		}
	});
	return made;
}

/**
 * Puts a group onto `c`, its top-left at `at` on `tab`, off any field already at a spot it
 * takes, so repeated pastes fan out. Returns the new fields' ids, which `id` makes.
 */
export function place(
	g: Group,
	c: Character,
	clocks: Clock[],
	tab: string,
	at: { x: number; y: number },
	room: Sheet['others'] = [],
	id: () => string = newId
): string[] {
	const boxAt = (f: Field, d: { x: number; y: number }) =>
		clamp({ ...f.box, x: f.box.x + d.x, y: f.box.y + d.y });
	const taken = (f: Field, d: { x: number; y: number }) => {
		const b = boxAt(f, d);
		return c.fields.some((o) => o.tab === tab && o.box.x === b.x && o.box.y === b.y);
	};
	let d = at;
	while (g.fields.some((f) => taken(f, d))) d = { x: d.x + 2 * SNAP, y: d.y + 2 * SNAP };

	// Its columns too: a rule knows a button in a row by its column's id alone.
	const old = g.fields.flatMap((f) => [f.id, ...(f.columns ?? []).map((k) => k.id)]);
	const ids = new Map(old.map((x) => [x, id()]));
	const made = make(g, c.fields, clocks, ids, (f) => ({ tab, box: boxAt(f, d) }), room, c.id);
	const { sheet } = g;
	const from = (at: string | undefined) => {
		const f = g.fields.find((f) => sheet !== undefined && at === globalId({ id: sheet }, f));
		return f ? globalId(c, { id: ids.get(f.id)! }) : at;
	};
	for (const x of made.flatMap((f) => [f, ...(f.columns ?? [])])) if (x.from) x.from = from(x.from);
	// A copied binding is a new one, apart from the fields it was copied from.
	const binds = new Map<string, string>();
	for (const f of made) {
		if (!f.bind) continue;
		if (!binds.has(f.bind)) binds.set(f.bind, id());
		f.bind = binds.get(f.bind);
	}
	loosen(made);
	for (const f of g.fields) {
		const v = g.values?.[f.id];
		if (v === undefined) continue;
		const own = clone(v);
		if (isRows(own))
			for (const r of own) {
				const cells = Object.entries(r.cells);
				r.cells = Object.fromEntries(cells.map(([k, x]) => [ids.get(k) ?? k, x]));
				if (r.link) r.link.table = from(r.link.table)!;
			}
		c.values[ids.get(f.id)!] = own;
	}
	c.fields.push(...made);
	return made.map((f) => f.id);
}
