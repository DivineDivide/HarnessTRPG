import type { KindRules } from '.';
import { valueOf } from '../fields';
import { cleanText } from '../limits';

export const image: KindRules = {
	typed: (_, typed) => ({ value: cleanText(typed).trim() }),
	fill: (f) => valueOf(f) as string
};
