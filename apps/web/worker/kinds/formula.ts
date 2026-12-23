import { FormulaError, isErr, show } from 'engine/formula';
import type { KindRules, Typing } from '.';
import { TableError } from '../limits';
import { readTyped } from '../names';
import { say } from '../say';
import { sign, signed } from '../sheet';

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

export const formula: KindRules = {
	typed: (f, text, at) => ({ value: '', formula: written(text, at, f.formula) }),
	fill(f, { table, thing }) {
		const v = table.answers.of(thing, f);
		if (isErr(v))
			throw new TableError(say('{field} has no answer: {code}', { field: f.label, code: v.err }));
		return show(v);
	}
};
