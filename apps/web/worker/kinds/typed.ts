import { say } from '../say';
import type { FieldData } from '../fields';
import { cleanText, TableError } from '../limits';

const NUMBER = /^[-−]?\d+(\.\d+)?$/;
const OF_MAX = /^([-−]?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/;
const CHANGE = /^[-−+]\s*\d+(\.\d+)?$/;

function toNumber(text: string): number {
	const n = Number(text.replace('−', '-').replace(/\s/g, ''));
	if (!Number.isFinite(n)) throw new TableError(say('That number is too big.'));
	return n;
}

/** What a typed number means: 7 sets, -7 or +7 changes, 7/10 sets both; anything else is none. */
export function readNumber(text: string, now: number): { n: number; max?: number } | undefined {
	const t = text.trim();
	if (CHANGE.test(t)) return { n: now + toNumber(t) };
	if (NUMBER.test(t)) return { n: toNumber(t) };
	const of = OF_MAX.exec(t);
	return of ? { n: toNumber(of[1]), max: toNumber(of[2]) } : undefined;
}

export const notNumber = (label: string) =>
	new TableError(say('{field} is a number: type 7, -7 or 7/10.', { field: label }));

/** The site draws a thing's Picture, so a field of that name is one whatever is typed. */
export const isPicture = (label: string) => label.toLowerCase() === 'picture';

/** A new field's kind and value: 12 is a number, 12/15 a number with a most, else text. */
export function guess(label: string, text: string): Pick<FieldData, 'kind' | 'value'> {
	if (isPicture(label)) return { kind: 'image', value: cleanText(text).trim() };
	const n = readNumber(text, 0);
	if (!n) return { kind: 'text', value: cleanText(text) };
	if (n.max === undefined) return { kind: 'number', value: n.n };
	return { kind: 'resource', value: { cur: n.n, max: n.max } };
}
