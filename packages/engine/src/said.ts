// What is said to a person is an English phrase and what fills its {slots}, never finished text,
// so that whoever shows it can say it in their own language.

export interface Said {
	p: string;
	v?: Record<string, string | number | Said>;
}
/** Text that is the same in every language, such as a name or a roll, needs no phrase. */
export type Words = string | Said;

export const say = (p: string, v?: Said['v']): Said => (v ? { p, v } : { p });

/** Marks a list of phrases, so that each is known to need a translation. */
export const phrases = <const T>(all: T): T => all;

/** The words as text. `phrase` gives a phrase's translation; without one it stays English. */
export function read(w: Words, phrase: (p: string) => string = (p) => p): string {
	if (typeof w === 'string') return w;
	return phrase(w.p).replace(/\{(\w+)\}/g, (slot, k: string) => {
		const x = w.v?.[k];
		return x === undefined ? slot : typeof x === 'object' ? read(x, phrase) : String(x);
	});
}

/** An error that is said to a person. Its `message` is the English of it. */
export class Told extends Error {
	constructor(readonly said: Words) {
		super(read(said));
	}
}
