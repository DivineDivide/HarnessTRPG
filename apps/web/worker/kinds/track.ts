import type { KindRules } from '.';
import { labelOf, valueOf, type Field } from '../fields';
import { notNumber, readNumber } from './typed';

export const MOST_BOXES = 100;
const boxes = (f: Field) => valueOf(f) as boolean[];
const ticks = (f: Field) => boxes(f).filter(Boolean).length;

/** Boxes to tick. Typed as a number is: 2 ticks two, +1 one more, 2/6 makes six boxes. */
export const track: KindRules = {
	typed(f, text) {
		const to = readNumber(text, ticks(f));
		if (!to) throw notNumber(labelOf(f));
		const length = Math.min(MOST_BOXES, Math.round(to.max ?? boxes(f).length));
		return { value: Array.from({ length }, (_, i) => i < to.n) };
	},
	fill: (f) => String(ticks(f)),
	brief: ticks
};
