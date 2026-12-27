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
import { labelOf, type Fixed } from './fields';
import { givenOf } from './given';
import type { ViewThing } from './protocol';

const same = (s: string) => s.trim().toLowerCase();
/** A formula writes a name in [brackets], so it can hold none itself. */
const plain = (s: string) => s.replaceAll('[', '(').replaceAll(']', ')');

/**
 * The fields of the thing `self` by their labels, and those of everything this person may look
 * inside as `Name!Label`, each with what can be asked of anything. Of what is closed only that is
 * named. Things of one name are told apart by what holds them, as in `[Revolver (Alice)]!Ammo`,
 * and by a number after that.
 */
export function namesIn(things: readonly ViewThing[], self: string): Name[] {
	const open = things.filter((t) => t.inside);
	const by = new Map(things.map((t) => [t.id, t]));
	const shut = things.filter((t) => !t.inside);
	const counted = (all: readonly ViewThing[]) => {
		const count = new Map<string, number>();
		for (const t of all) count.set(same(t.name), (count.get(same(t.name)) ?? 0) + 1);
		return count;
	};
	const [count, closed] = [counted(open), counted(shut)];
	// A closed one gives way, so that an open one is called what it was without it.
	const single = (t: ViewThing) =>
		(t.inside ? count : closed).get(same(t.name)) === 1 && (t.inside || !count.has(same(t.name)));
	const taken = new Set(things.filter(single).map((t) => same(t.name)));
	const called = (t: ViewThing): string => {
		if (single(t)) return plain(t.name);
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
			label: plain(labelOf(f)),
			kind: f.kind === 'tree' ? 'map' : f.kind,
			columns: f.columns as Name['columns'],
			...more(f.id)
		}));
	const own = by.get(self);
	return [
		...(own ? [...names(own, (id) => ({ id })), ...givenOf(own, true)] : []),
		...[...open, ...shut].flatMap((t) => {
			const of = called(t);
			const given = givenOf(t, false).filter(({ id }) => t.inside || id !== '_mark');
			return [
				...names(t, (id) => ({ id: `${t.id}!${id}`, of })),
				...given.map((g) => ({ ...g, id: `${t.id}!${g.id}`, of }))
			];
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
		throw new FormulaError('it is longer than {n} letters', { n: FORMULA_MOST });
	try {
		const names = [...rowNames(row), ...namesIn(things, self)];
		const text = (part === 'then' ? compileLine : compile)(typed, names);
		if (part === 'formula' && rolls(parse(text))) throw new FormulaError('only a Move rolls dice');
		recast(text, (m) => {
			const of = m.k === 'name' && m.of;
			const all = of ? things.filter((t) => same(t.name) === same(of)) : [];
			const open = all.filter((t) => t.inside);
			const called = open.length ? open : all;
			if (called.length > 1)
				throw new FormulaError('{n} things are called "{name}": pick one', {
					n: called.length,
					name: called[0].name
				});
			// A rule that fails stops a press for all, so it is refused before it can.
			if (m.k === 'name' && part !== 'formula')
				throw new FormulaError('nothing is called "{name}"', {
					name: `${of ? `${of}!` : ''}${m.s}`
				});
			return undefined;
		});
		return text;
	} catch (e) {
		if (e instanceof RangeError) throw new FormulaError('its brackets go too deep');
		throw e;
	}
}
