import { FormulaError, isErr, show } from 'engine/formula';
import type { KindRules, Typing } from '.';
import { TableError } from '../limits';
import { FORMULA_MOST, readTyped } from '../names';
import { say } from '../say';
import { sign, signed } from '../sheet';
import type { Viewer } from '../tree';

/** What is stored for a formula typed over `was`. The same words stay whoever's they were. */
export function written(typed: string, { table, v, thing }: Typing, was = ''): string {
	try {
		const text = readTyped(typed, table.view(v.id).things, thing.id);
		return signed(was).text === text ? was : sign(v, text);
	} catch (e) {
		if (!(e instanceof FormulaError)) throw e;
		throw new TableError(say("That formula can't be read: {why}.", { why: e.message }));
	}
}

/**
 * A message with every formula in it the sender's own, however deep, such as in pasted fields:
 * a page that could say who wrote one could read all that the GM may.
 */
export function ownWords<T>(v: Viewer, m: T): T {
	if (Array.isArray(m)) return m.map((x) => ownWords(v, x)) as T;
	if (typeof m !== 'object' || !m) return m;
	const own = Object.entries(m).map(([k, x]) => {
		if ((k !== 'formula' && k !== 'showIf') || typeof x !== 'string') return [k, ownWords(v, x)];
		const { text } = signed(x);
		if (text.length > FORMULA_MOST)
			throw new TableError(say('A formula holds at most {n} letters.', { n: FORMULA_MOST }));
		return [k, sign(v, text)];
	});
	return Object.fromEntries(own) as T;
}

export const formula: KindRules = {
	typed: (f, text, at) => ({ value: '', formula: written(text, at, f.formula) }),
	fill(f, { table, thing }) {
		const v = table.answers.of(thing, f);
		if (isErr(v))
			throw new TableError(say('{field} has no answer: {code}', { field: f.label, code: v.err }));
		return show(v);
	}
};
