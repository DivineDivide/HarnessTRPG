// Built-in fields go by an English name in all that is stored and sent. Here a sentence of the
// room's gets the reader's word for them, slot by slot: a slot that can hold a field's name is known
// by its phrase, so that a thing or a person of the same name keeps it.
import { BUILT_IN } from '../worker/fields';
import type { Said, Words } from '../worker/say';

type Phrase = (p: string) => string;

const ANY = `(?:${BUILT_IN.join('|')})`;
/** How a slot has the name: alone, before a row or a column, after its thing, or in a list. */
const ALONE = new RegExp(`^${ANY}$`);
const FIRST = new RegExp(`^${ANY}(?=$|, |: )`);
const LAST = new RegExp(`(?<=^|: )${ANY}$`);
/** And as a formula writes it. */
const READ = new RegExp(`(?<=^|!)${ANY}$`);
const EACH = new RegExp(`(?<=^|, )${ANY}(?=$|, )`, 'g');
/**
 * What rules changed is kept as text: `Statuses Poison: Left 3 → 2, Notes "a → b" → "c"`. Of the
 * built-in ones only Statuses has rows, and a text with an arrow of its own stands in quotes.
 */
const NEWS = new RegExp(`(?<=^|, | · )(?:Statuses(?= |$)|${ANY}(?= (?:— → )?".* → ))`, 'gs');

const SLOTS: Record<string, RegExp> = { field: ALONE, fields: EACH, clock: ALONE };
const PHRASES: Record<string, Record<string, RegExp | undefined>> = {
	// It repeats what someone wrote, and tells them that it is nowhere.
	'No field {field}.': { field: undefined },
	'the rule on {field} failed. {why}': { field: FIRST },
	'The rule on {field} fails. {why}': { field: LAST },
	'{thing}: the rules of {field} changed': { field: FIRST },
	'{field} on {thing} is called {now} here.': { now: ALONE },
	'{name}: this room has one of its own, which rules go by here.': { name: ALONE },
	'{name}: only the GM adds one to a room.': { name: ALONE },
	'{was} is now {now}': { was: ALONE, now: ALONE },
	'{what} now draws on {source}': { what: FIRST, source: LAST },
	'{what} draws on no table any more': { what: FIRST },
	'{thing}: another look or place for {what}': { what: EACH },
	'{thing}: {text}': { text: NEWS },
	'{a}, {b}': { a: NEWS, b: NEWS },
	'{a} · {b}': { a: NEWS, b: NEWS },
	'{press} changed nothing': { press: NEWS },
	// The engine's, on a formula or a rule.
	'{name} has no .{part}': { name: READ },
	'{name} has no such column': { name: READ },
	'{name} has no columns': { name: READ },
	'{name} has {has}, not {given}': { name: READ },
	'{name} has no column to name a row by': { name: READ },
	"{name} keeps only its map's current place": { name: READ },
	'{name} is nowhere': { name: READ },
	'{name} reaches itself': { name: READ },
	'{name} {why}': { name: READ },
	'{table} has no "{name}"': { table: LAST }
};
/** Every phrase that is named here, for a test to see that each is still said. */
export const KNOWN = Object.keys(PHRASES);

/** The words, with each built-in field in them called what `phrase` makes of its name. */
export function named(words: Words, phrase: Phrase): Words {
	return typeof words === 'string' ? words.replace(NEWS, phrase) : inSlots(words, phrase);
}

function inSlots({ p, v, ...rest }: Said, phrase: Phrase, whole?: RegExp): Said {
	if (!v) return { p, ...rest };
	const slots = { ...SLOTS, ...PHRASES[p] };
	// A thing's new name is a link to it, and a field's is only text.
	if (p === '{was} is now {now}' && typeof v.now === 'object') slots.was = undefined;
	// Where a name is meant, that is its thing and it, or it and its row.
	if (whole) Object.assign(slots, { text: whole, a: whole, b: undefined });
	const put = ([slot, x]: [string, string | number | Said]) => {
		const how = slots[slot];
		if (typeof x === 'string') return [slot, how ? x.replace(how, phrase) : x];
		if (typeof x === 'number') return [slot, x];
		return [slot, inSlots(x, phrase, how && how !== NEWS ? how : undefined)];
	};
	return { p, ...rest, v: Object.fromEntries(Object.entries(v).map(put)) };
}
