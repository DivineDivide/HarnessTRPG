import { tagsIn } from 'engine/doc';
import type { KindRules } from '.';
import { valueOf } from '../fields';
import { cleanText } from '../limits';

export const tags: KindRules = {
	typed: (_, typed) => ({ value: [...new Set(tagsIn(cleanText(typed)))] }),
	fill: (f) => (valueOf(f) as string[]).join(', ')
};
