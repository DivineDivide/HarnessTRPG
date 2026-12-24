import type { KindRules } from '.';
import { labelOf } from '../fields';
import { TableError } from '../limits';
import { say } from '../say';

/** For a kind whose value nobody types, until its own file says more. */
export const untyped: KindRules = {
	typed(f) {
		throw new TableError(say("{field} can't be typed into.", { field: labelOf(f) }));
	},
	fill: () => ''
};
