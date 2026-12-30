// Every phrase the page shows goes through `t`, and everything the room says through `told`,
// so a language is one list of phrases and no change to the screens.
import { BUILT_IN, labelOf } from '../worker/fields';
import { read, type Said, type Words } from '../worker/say';
import { translated } from './language.svelte';
import { named } from './named';

/** A phrase, its {slots} filled. */
export const t = (phrase: string, slots?: Said['v']): string =>
	read({ p: phrase, v: slots }, translated);

/** What the room said, in this reader's language. Text alone is somebody's own words. */
export const told = (words: Words): string =>
	typeof words === 'string' ? words : read(named(words, translated), translated);

/** A field, or a table's column drawn as one: that is always called what someone called it. */
interface Called {
	label: string;
	column?: true;
}
const builtIn = new Set(BUILT_IN);
/**
 * What the page calls a field, with its marks. One that is spelled as a built-in one is called by
 * this reader's word for that, whoever added it; every other is as it was written.
 */
export const fieldLabel = ({ label, column }: Called): string =>
	!column && builtIn.has(label) ? translated(label) : label;
/** The same where nothing is bold or slanted. */
export const fieldName = (f: Called): string => labelOf({ label: fieldLabel(f) });
