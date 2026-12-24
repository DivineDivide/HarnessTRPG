import type { KindRules } from '.';
import { labelOf, valueOf, type Field, type Resource } from '../fields';
import { notNumber, readNumber } from './typed';

const now = (f: Field) => valueOf(f) as Resource;

export const resource: KindRules = {
	typed(f, text) {
		const to = readNumber(text, now(f).cur);
		if (!to) throw notNumber(labelOf(f));
		return { value: { cur: to.n, max: to.max ?? now(f).max } };
	},
	/** 12 typed for a new one is all 12 of 12. */
	first(text) {
		const n = readNumber(text, 0);
		return n && { cur: n.n, max: n.max ?? n.n };
	},
	fill: (f) => String(now(f).cur),
	brief: (f) => now(f).cur
};
