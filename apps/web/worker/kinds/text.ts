import type { KindRules } from '.';
import { valueOf } from '../fields';
import { cleanText } from '../limits';

export const text: KindRules = {
	typed: (_, typed) => ({ value: cleanText(typed) }),
	fill: (f) => valueOf(f) as string
};
