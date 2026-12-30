import { Told } from 'engine/said';
import { say } from './say';

/** Refused, with a reason to show the person who asked. */
export class TableError extends Told {}

export const gone = () => new TableError(say('That is gone.'));

export const LIMITS = {
	name: 80,
	label: 40,
	text: 20_000,
	/** An Excel card has a field for each skill, and one for each number it is worked out from. */
	fields: 200,
	things: 1000,
	/** Bytes of one stored row: a thing, or a change with what takes it back. */
	row: 1_900_000,
	/** Bytes of all a room's things: they are in memory together while it is awake. */
	room: 10_000_000
} as const;

export const bytes = (s: string) => new TextEncoder().encode(s).byteLength;

export function cleanName(name: unknown): string {
	if (typeof name !== 'string' || !name.trim()) throw new TableError(say('A thing needs a name.'));
	return name.trim().slice(0, LIMITS.name);
}

export function cleanLabel(label: unknown): string {
	if (typeof label !== 'string' || !label.trim())
		throw new TableError(say('A field needs a name.'));
	if (/[{}]/.test(label)) throw new TableError(say("A field's name can't hold a { or a }."));
	return label.trim().slice(0, LIMITS.label);
}

export function cleanText(text: unknown, most: number = LIMITS.text): string {
	if (typeof text !== 'string') throw new TableError(say('That is not text.'));
	if (text.length > most)
		throw new TableError(say('A text holds at most {n} letters.', { n: most }));
	return text;
}
