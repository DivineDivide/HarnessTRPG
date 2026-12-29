// A roll as the page draws it: its dice, what they came to, and what that changed. Each reader's
// holds only what they may know of.
import type { Face } from 'engine/dice';
import { phrases, type Words } from './say';

export const HOW = phrases({
	success: 'Success',
	failure: 'Failure',
	critical: 'Critical',
	fumble: 'Fumble'
});
export type How = keyof typeof HOW;

export interface Drawn {
	/** What was pressed, and whose it is. */
	title?: Words[];
	/** The dice as they were asked for, where nothing was pressed that this person sees. */
	ask?: string;
	/** The first of the dice, and how many more there were. */
	faces: Face[];
	more?: number;
	/** What was added to them. */
	plus?: number;
	/** What a d100 had to stay under. */
	need?: number;
	/** What it came to. */
	out?: string;
	how?: How;
	/** The rules' own word for how it went, where that says more than `how`. */
	word?: string;
	/** Kept between the roller, the GM and whom it was for. */
	secret?: true;
	/** Somebody else's secret: there is nothing here but what it changed in plain sight. */
	hidden?: true;
	/** What the rules that heard it did. */
	did?: Words[];
}

const MOST_DRAWN = 20;

export const facesOf = (all: Face[]): Pick<Drawn, 'faces' | 'more'> => ({
	faces: all.slice(0, MOST_DRAWN),
	...(all.length > MOST_DRAWN && { more: all.length - MOST_DRAWN })
});

/** A result as Fate writes it, where a plain 2 could be a face: +2. */
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/**
 * A result with the dice it came from. Fate dice always add up, so what the result has beyond
 * them is what was added; of other dice nothing is inferred.
 */
export function came(all: Face[], out: string | undefined): Pick<Drawn, 'out' | 'plus'> {
	const n = Number(out);
	if (!all.length || !all.every(([sides]) => sides === 'F') || !out?.trim() || !Number.isFinite(n))
		return out === undefined ? {} : { out };
	const plus = n - all.reduce((sum, [, face]) => sum + face, 0);
	return { out: signed(n), ...(plus && { plus }) };
}
