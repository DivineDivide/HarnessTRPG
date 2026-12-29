import { describe, expect, it } from 'vitest';
import { link, say } from '../../worker/say';
import { bitsOf, drawnOf, grouped, rowOf } from './lines';

const MIN = 60_000;
const line = (more: object) => ({ at: 0, who: 'Ann', by: 'ann', text: 'x', ...more });

describe('lines under one name', () => {
	const sizes = (...all: object[]) =>
		grouped(all.map((l, i) => line({ at: i, ...l }))).map((g) => g.length);

	it('are of one person, one kind, one voice and one reader', () => {
		const chat = { kind: 'chat' };
		expect(sizes({}, {}, chat, chat, {})).toEqual([2, 2, 1]);
		expect(sizes(chat, { ...chat, who: 'Bo', by: 'bo' })).toEqual([1, 1]);
		const mira = { ...chat, as: link({ id: 'm', name: 'Mira' }) };
		expect(sizes(chat, mira, mira, { ...chat, to: 'Bo' })).toEqual([1, 2, 1]);
	});

	it('are never rolls, nor far apart in time', () => {
		expect(sizes({ kind: 'dice' }, { kind: 'dice' })).toEqual([1, 1]);
		expect(sizes({ at: 0 }, { at: 4 * MIN }, { at: 8 * MIN }, { at: 14 * MIN })).toEqual([3, 1]);
	});
});

describe('a sentence in pieces', () => {
	const [rope, bo] = [link({ id: 'r', name: 'Rope' }), link({ id: 'b', name: 'Bo' })];

	it('keeps which thing a name is of, and where it went', () => {
		const moved = say('moves {thing} to {to}', { thing: rope, to: bo });
		expect(bitsOf(moved)).toEqual([
			{ text: 'moves ' },
			{ text: 'Rope', name: true, id: 'r' },
			{ text: ' to ' },
			{ text: 'Bo', name: true, id: 'b', as: 'place' }
		]);
		// In another language its names may stand elsewhere.
		const other = bitsOf(moved, (p) => (p.startsWith('moves') ? '{to} < {thing}' : p));
		expect(other.map((b) => b.text)).toEqual(['Bo', ' < ', 'Rope']);
	});

	it('names what this person no longer sees with nothing to open', () => {
		expect(bitsOf({ p: '{name}', v: { name: 'Rope' } })).toEqual([{ text: 'Rope', name: true }]);
	});

	it('knows an unnamed new thing, and what a value became', () => {
		const added = say('adds {what} to {where}', { what: { p: 'an item', id: 'n' }, where: bo });
		expect(bitsOf(added)[1]).toEqual({ text: 'an item', name: true, id: 'n' });
		const hp = say('{field} {was} → {now}', { field: 'HP', was: 9, now: 7 });
		expect(bitsOf(hp).at(-1)).toEqual({ text: '7', as: 'now' });
	});

	it('is shorter beside its sign, and whole where it has none of its own', () => {
		const moved = say('moves {thing} from {from} to {to}', { thing: rope, from: 'A', to: bo });
		const { sign, words } = rowOf(moved);
		expect([sign, bitsOf(words).map((b) => b.text)]).toEqual([
			'forth',
			['Rope', ' ', 'A', ' → ', 'Bo']
		]);
		const own = say('In {place}, the group is led by {who}', { place: bo, who: 'Ann' });
		expect(rowOf(own)).toEqual({ sign: 'pen', words: own });
		expect(rowOf('plain')).toEqual({ sign: 'pen', words: 'plain' });
	});
});

it('draws a roll from before its dice were kept by its text alone', () => {
	const text = '(1D100<=50) → 23 → Special';
	expect(drawnOf({ text, kind: 'dice' })).toEqual({
		ask: '(1D100<=50)',
		faces: [],
		out: '23 → Special'
	});
	const did = say('{field} changed', { field: 'HP' });
	expect(drawnOf({ text: say('{roll} · {did}', { roll: '1d4', did }), kind: 'dice' })).toEqual({
		ask: '1d4',
		faces: [],
		did: [did]
	});
});
