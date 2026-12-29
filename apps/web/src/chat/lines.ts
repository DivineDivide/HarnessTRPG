// The chat's lines as they are drawn: which stand under one name, and what a sentence is made of.
import type { Drawn } from '../../worker/drawn';
import type { Line } from '../../worker/protocol';
import { phrases, read, type Words } from '../../worker/say';
import type { IconName } from '../icons';

export const KINDS = phrases({ action: 'Action', chat: 'Chat', dice: 'Dice' });
export type ChatKind = keyof typeof KINDS;
export const KIND_ICON: Record<ChatKind, IconName> = {
	action: 'forth',
	chat: 'talk',
	dice: 'move'
};

export const kindOf = (l: Pick<Line, 'kind'>): ChatKind => l.kind ?? 'action';

/** After so long, what someone says or does stands under its own time. */
const TOGETHER_MS = 5 * 60_000;

type Told = Line & { at: number; who: Words; by?: string };

/** Lines of one person and kind that follow each other, under one name. A roll stands alone. */
export function grouped<T extends Told>(lines: readonly T[]): T[][] {
	const out: T[][] = [];
	const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
	for (const l of lines) {
		const [first] = out.at(-1) ?? [];
		const last = out.at(-1)?.at(-1);
		const joins =
			!!first &&
			l.kind !== 'dice' &&
			first.kind === l.kind &&
			l.at - last!.at < TOGETHER_MS &&
			same([first.who, first.by, first.as, first.to], [l.who, l.by, l.as, l.to]);
		if (joins) out.at(-1)!.push(l);
		else out.push([l]);
	}
	return out;
}

/** A piece of a sentence. A thing's name says which thing, unless this person may not see it. */
export interface Bit {
	text: string;
	name?: true;
	id?: string;
	/** Where something went, or what it became: the slot of its sentence that it fills. */
	as?: 'place' | 'now';
}

const PLACES = new Set(['from', 'to', 'where', 'place']);

/** A sentence in pieces, so that each name in it can open its thing. */
export function bitsOf(words: Words | number, phrase: (p: string) => string = (p) => p): Bit[] {
	if (typeof words !== 'object') return words === '' ? [] : [{ text: String(words) }];
	if (words.id || words.p === '{name}')
		return [{ text: read(words, phrase), name: true, ...(words.id && { id: words.id }) }];
	return phrase(words.p)
		.split(/\{(\w+)\}/)
		.flatMap((part, i): Bit[] => {
			if (i % 2 === 0) return part ? [{ text: part }] : [];
			const as = PLACES.has(part) ? 'place' : part === 'now' ? 'now' : undefined;
			const fills = bitsOf(words.v?.[part] ?? `{${part}}`, phrase);
			return as ? fills.map((bit) => ({ as, ...bit })) : fills;
		});
}

/** An action as one row: a sign for what was done, and what is left to say beside it. */
export interface Row {
	sign: IconName;
	words: Words;
}

/** What the room said of a step taken back before it struck the step's own line. */
const [BACK, AGAIN] = phrases(['takes back: {what}', 'does again: {what}']);

const SIGNS: Record<string, IconName> = {
	'joins the table': 'door',
	'moves {thing} from {from} to {to}': 'forth',
	'puts {thing} in {to}': 'forth',
	'takes {thing}': 'close',
	'removes {thing}': 'close',
	'adds {what} to {where}': 'plus',
	'adds {what} from a file to {where}': 'plus',
	'adds {what} from a file': 'plus',
	'copies {thing}': 'copy',
	'marks {thing}': 'mark',
	'takes the mark off {thing}': 'mark',
	'leads the group to {place}': 'forth',
	'shows {thing}': 'eye',
	'{thing} is seen by {who}': 'eye',
	'opens {thing}': 'unlock',
	[BACK]: 'undo',
	[AGAIN]: 'redo'
};

/** What is left of a sentence once its sign has said the rest. */
const SHORTER: Record<string, string> = phrases({
	'moves {thing} from {from} to {to}': '{thing} {from} → {to}',
	'puts {thing} in {to}': '{thing} → {to}',
	'takes {thing}': '{thing} is gone',
	'removes {thing}': '{thing} is removed',
	'adds {what} to {where}': '{what} in {where}'
});

export function rowOf(words: Words): Row {
	if (typeof words !== 'object') return { sign: 'pen', words };
	const { p } = words;
	return { sign: SIGNS[p] ?? 'pen', words: { ...words, p: SHORTER[p] ?? p } };
}

/**
 * What to draw of a roll. A line from before rolls kept their dice has its result in its text:
 * "(1D100<=50) → 23 → Special" is what was asked, then how it came out.
 */
export function drawnOf(l: Line): Drawn {
	if (l.roll) return l.roll;
	const { p, v } = typeof l.text === 'object' ? l.text : { p: '', v: undefined };
	const both = p === '{roll} · {did}' ? v! : undefined;
	const [ask, ...out] = read((both?.roll as Words) ?? l.text).split(' → ');
	return {
		ask,
		faces: [],
		...(out.length && { out: out.join(' → ') }),
		...(both && { did: [both.did as Words] })
	};
}
