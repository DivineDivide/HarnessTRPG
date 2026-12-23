import type { KindRules } from '.';
import { valueOf } from '../fields';
import { cleanText } from '../limits';

export const choice: KindRules = {
	typed: (_, typed) => ({ value: cleanText(typed) }),
	fill: (f) => valueOf(f) as string,
	brief: (f) => (valueOf(f) as string) || '—'
};
