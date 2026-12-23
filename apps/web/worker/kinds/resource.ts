import type { KindRules } from '.';
import { valueOf, type Field, type Resource } from '../fields';
import { notNumber, readNumber } from './typed';

const now = (f: Field) => valueOf(f) as Resource;

export const resource: KindRules = {
	typed(f, text) {
		const to = readNumber(text, now(f).cur);
		if (!to) throw notNumber(f.label);
		return { value: { cur: to.n, max: to.max ?? now(f).max } };
	},
	fill: (f) => String(now(f).cur),
	brief: (f) => now(f).cur
};
