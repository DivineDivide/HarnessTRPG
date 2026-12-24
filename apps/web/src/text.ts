// Every phrase the page shows goes through `t`, and everything the room says through `told`,
// so a language is one list of phrases and no change to the screens.
import { read, type Said, type Words } from '../worker/say';
import { translated } from './language.svelte';

/** A phrase, its {slots} filled. */
export const t = (phrase: string, slots?: Said['v']): string =>
	read({ p: phrase, v: slots }, translated);

/** What the room said, in this reader's language. */
export const told = (words: Words): string => read(words, translated);
