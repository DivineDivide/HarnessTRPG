import type { KindRules } from '.';
import { labelOf, valueOf } from '../fields';
import { notNumber, readNumber } from './typed';

export const number: KindRules = {
	typed(f, text) {
		const to = readNumber(text, valueOf(f) as number);
		if (!to) throw notNumber(labelOf(f));
		if (to.max === undefined) return { value: to.n };
		return { kind: 'resource', value: { cur: to.n, max: to.max } };
	},
	fill: (f) => String(valueOf(f)),
	brief: (f) => valueOf(f) as number
};
