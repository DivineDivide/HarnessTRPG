import type { Column } from 'engine/doc';
import { FormulaError, isErr, show } from 'engine/formula';
import type { KindRules, Typing } from '.';
import { labelOf, type Fixed } from '../fields';
import { TableError } from '../limits';
import { FORMULA_MOST, readTyped, type Part } from '../names';
import { say } from '../say';
import { sign, signed } from '../sheet';
import type { Viewer } from '../tree';

/** What is stored for a formula typed over `was`. The same words stay whoever's they were. */
export function written(
	typed: string,
	{ table, v, thing }: Typing,
	was = '',
	row: readonly Fixed<Column>[] = [],
	part: Part = 'formula'
): string {
	try {
		const text = readTyped(typed, table.view(v.id).things, thing.id, row, part);
		return signed(was).text === text ? was : sign(v, text);
	} catch (e) {
		if (!(e instanceof FormulaError)) throw e;
		throw new TableError(
			part === 'formula'
				? say("That formula can't be read: {why}.", { why: e.said })
				: say("That rule can't be read: {why}.", { why: e.said })
		);
	}
}

/** A formula, a condition, the table that rows are drawn from, and a rule's condition. */
const SIGNED = ['formula', 'showIf', 'from', 'if'];

/**
 * A message with every formula in it the sender's own, however deep, such as in pasted fields:
 * a page that could say who wrote one could read all that the GM may.
 */
export function ownWords<T>(v: Viewer, m: T): T {
	if (Array.isArray(m)) return m.map((x) => ownWords(v, x)) as T;
	if (typeof m !== 'object' || !m) return m;
	const mine = (x: string) => {
		const { text } = signed(x);
		if (text.length > FORMULA_MOST)
			throw new TableError(say('A formula holds at most {n} letters.', { n: FORMULA_MOST }));
		return sign(v, text);
	};
	const own = Object.entries(m).map(([k, x]) => {
		// By the ids of columns, which a file may call anything, and no cell holds a formula.
		if (k === 'cells') return [k, x];
		if (k === 'link' && typeof x?.table === 'string')
			return [k, { ...x, table: sign(v, signed(x.table).text) }];
		// The lines of a rule, each of which may be someone else's.
		if (k === 'then' && Array.isArray(x))
			return [k, x.map((line) => (typeof line === 'string' ? mine(line) : ownWords(v, line)))];
		if (!SIGNED.includes(k) || typeof x !== 'string') return [k, ownWords(v, x)];
		// A roll is also from somewhere: a thing, and no field of it.
		if (k === 'from' && !x.includes('!')) return [k, x];
		return [k, mine(x)];
	});
	return Object.fromEntries(own) as T;
}

export const formula: KindRules = {
	typed: (f, text, at) => ({ value: '', formula: written(text, at, f.formula) }),
	fill(f, { table, thing }) {
		const v = table.answers.of(thing, f);
		if (isErr(v))
			throw new TableError(
				say('{field} has no answer: {code}', { field: labelOf(f), code: v.err })
			);
		return show(v);
	}
};
