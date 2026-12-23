// What the room says is an English phrase and what fills its {slots}, never finished text:
// the log is kept for good, and each page shows it in its own reader's language.

export interface Said {
	p: string;
	v?: Record<string, string | number | Said>;
}
/** Text that is the same in every language, such as a name or a roll, needs no phrase. */
export type Words = string | Said;

export const say = (p: string, v?: Said['v']): Said => (v ? { p, v } : { p });

/** The words as text. `phrase` gives a phrase's translation; without one it stays English. */
export function read(w: Words, phrase: (p: string) => string = (p) => p): string {
	if (typeof w === 'string') return w;
	return phrase(w.p).replace(/\{(\w+)\}/g, (slot, k: string) => {
		const x = w.v?.[k];
		return x === undefined ? slot : typeof x === 'object' ? read(x, phrase) : String(x);
	});
}
