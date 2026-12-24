import type { KindRules } from '.';
import { labelOf, valueOf } from '../fields';
import { TableError } from '../limits';
import { say } from '../say';
import { readNumber } from './typed';

/** The reading a clock starts at, and goes back to. */
export const FIRST = 1;

export const clock: KindRules = {
	/** Its reading is also what its turns are found by, so it goes one at a time. */
	typed(f) {
		throw new TableError(say('{field} moves by Next and Back.', { field: labelOf(f) }));
	},
	/** A whole number typed for a new one is where it starts. */
	start(text) {
		const n = readNumber(text, 0)?.n;
		return { value: Number.isSafeInteger(n) ? Math.max(FIRST, n!) : FIRST };
	},
	fill: (f) => String(valueOf(f)),
	brief: (f) => valueOf(f) as number
};
