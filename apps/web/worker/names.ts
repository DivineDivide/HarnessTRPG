// What a person can name in a formula. The page's editor and the room both ask here, so what
// is picked from a suggestion is what the room reads.
import type { Column } from 'engine/doc';
import {
	compile,
	compileLine,
	FormulaError,
	parse,
	recast,
	rolls,
	type Name
} from 'engine/formula';
import { plainName } from 'engine/markdown';
import type { Fixed } from './fields';
import type { ViewThing } from './protocol';

const same = (s: string) => s.trim().toLowerCase();
/** A formula writes a name in [brackets], so it can hold none itself. */
const plain = (s: string) => s.replaceAll('[', '(').replaceAll(']', ')');

/**
 * The fields of the thing `self` by their labels, and those of everything this person may look
 * inside as `Name!Label`. Things of one name are told apart by what holds them, as in
 * `[Revolver (Alice)]!Ammo`, and by a number after that.
 */
export function namesIn(things: readonly ViewThing[], self: string): Name[] {
	const open = things.filter((t) => t.inside);
	const by = new Map(things.map((t) => [t.id, t]));
	const count = new Map<string, number>();
	for (const t of open) count.set(same(t.name), (count.get(same(t.name)) ?? 0) + 1);
	const taken = new Set([...count].filter(([, n]) => n === 1).map(([name]) => name));
	const called = (t: ViewThing): string => {
		if (count.get(same(t.name)) === 1) return plain(t.name);
		const holder = by.get(t.parent ?? '')?.name;
		const full = plain(holder ? `${t.name} (${holder})` : t.name);
		let name = full;
		for (let n = 2; taken.has(same(name)); n++) name = `${full} ${n}`;
		taken.add(same(name));
		return name;
	};
	const names = (t: ViewThing, more: (field: string) => Pick<Name, 'id' | 'of'>): Name[] =>
		t.fields.map((f) => ({
			// Bold or slanted, it is written without its marks.
			label: plain(/[*_~`\\]/.test(f.label) ? plainName(f.label) : f.label),
			kind: f.kind,
			columns: f.columns as Name['columns'],
			...more(f.id)
		}));
	const own = by.get(self);
	return [
		...(own ? names(own, (id) => ({ id })) : []),
		...open.flatMap((t) => {
			const of = called(t);
			return names(t, (id) => ({ id: `${t.id}!${id}`, of }));
		})
	];
}

/** A table's columns, as a formula worked out row by row names them. */
export const rowNames = (columns: readonly Fixed<Column>[]): Name[] =>
	columns.map((c) => ({ id: c.id, label: plain(c.name), kind: c.kind, row: true }));

/** As in Excel. */
export const FORMULA_MOST = 8192;

/** What a text is: a formula, or a rule's condition or one line of what it does. */
export type Part = 'formula' | 'if' | 'then';

/**
 * What someone typed on the thing `self`, its names as ids; blank for no formula. Throws
 * `FormulaError` saying what is wrong. In a table's `row`, its columns are names too. The page
 * asks it first, to say so beside the box.
 */
export function readTyped(
	typed: string,
	things: readonly ViewThing[],
	self: string,
	row: readonly Fixed<Column>[] = [],
	part: Part = 'formula'
): string {
	if (/^\s*=?\s*$/.test(typed)) return '';
	if (typed.length > FORMULA_MOST)
		throw new FormulaError(`it is longer than ${FORMULA_MOST} letters`);
	try {
		const names = [...rowNames(row), ...namesIn(things, self)];
		const text = (part === 'then' ? compileLine : compile)(typed, names);
		if (part === 'formula' && rolls(parse(text))) throw new FormulaError('only a Move rolls dice');
		recast(text, (m) => {
			const of = m.k === 'name' && m.of;
			const called = of ? things.filter((t) => t.inside && same(t.name) === same(of)) : [];
			if (called.length > 1)
				throw new FormulaError(`${called.length} things are called "${called[0].name}": pick one`);
			// A rule that fails stops a press for all, so it is refused before it can.
			if (m.k === 'name' && part !== 'formula')
				throw new FormulaError(`nothing is called "${of ? `${of}!` : ''}${m.s}"`);
			return undefined;
		});
		return text;
	} catch (e) {
		if (e instanceof RangeError) throw new FormulaError('its brackets go too deep');
		throw e;
	}
}
