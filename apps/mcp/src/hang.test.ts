import { describe, expect, it } from 'vitest';
import type { ViewField } from '../../web/worker/protocol';
import { hung, moves, type Hung } from './hang';

const NAMES = ['Fireseed', 'Blastwave', 'Icewall', 'Stormcall', 'Ember', 'Ember'];
/** Known by the column called Name, as the room knows its rows, and not by the first there is. */
const upgrades = {
	id: 'upgrades',
	label: 'Upgrades',
	kind: 'table',
	columns: [
		{ id: 'k', name: 'Kind', kind: 'choice' },
		{ id: 'n', name: 'Name', kind: 'text' }
	],
	value: NAMES.map((n, i) => ({ id: `r${i}`, cells: { k: 'Spell', n } }))
} as unknown as ViewField;
/** Blastwave below Fireseed, and Icewall below that. */
const now: Hung = { r0: '', r1: 'r0', r2: 'r1' };
const list = (...all: [row: unknown, below?: unknown][]) =>
	all.map(([row, below]) => ({ row, below }));

describe('where a list hangs the rows of a tree', () => {
	it('takes a row by name or number, a blank for a root and a word for off the tree', () => {
		expect(hung(upgrades, {}, list(['icewall', 1], ['1', ''], [2, 'Fireseed']))).toEqual({
			r0: '',
			r1: 'r0',
			r2: 'r0'
		});
		expect(hung(upgrades, now, list(['Icewall', 'off']))).toEqual({ r0: '', r1: 'r0' });
	});

	it('leaves alone what it does not name, and makes a root of what hung from a row taken off', () => {
		expect(hung(upgrades, now, list(['Stormcall', '']))).toEqual({ ...now, r3: '' });
		expect(hung(upgrades, now, list(['Fireseed', 'off']))).toEqual({ r1: '', r2: 'r1' });
	});

	it.each([
		['a row that is not there', list(['Frost', '']), /Upgrades has no row Frost.*2 Blastwave/],
		['one it can’t hang from', list(['Stormcall', 'Frost']), /Upgrades has no row Frost/],
		['a name that two rows have', list(['Ember', '']), /2 rows .* called Ember. Say its number/],
		['a row named twice', list([1, ''], ['Fireseed', 2]), /Fireseed is in the list twice/],
		['a row without a place', list(['Fireseed']), /Fireseed needs below: a row, "" .* or "off"/],
		['a row that is off the tree', list([4, 5]), /Stormcall can't hang below Ember, which is off/],
		['itself', list([1, 1]), /Fireseed below Fireseed is a loop/],
		['a loop in the list', list([4, 5], [5, 4]), /Stormcall below Ember below Stormcall is a loop/],
		[
			'a loop with what hangs there',
			list(['Fireseed', 'Icewall'], ['Stormcall', 'Icewall']),
			/^Fireseed below Icewall below Blastwave below Fireseed is a loop: hang one of them/
		]
	])('refuses %s in words that help', (_, all, says) => {
		expect(() => hung(upgrades, now, all)).toThrow(says);
	});
});

describe('the way from one tree to another', () => {
	it('hangs each after what it hangs from, and nothing that hangs there already', () => {
		expect(moves({}, { r2: 'r1', r1: 'r0', r0: '' }).map((m) => m.row)).toEqual(['r0', 'r1', 'r2']);
		expect(moves(now, { ...now, r2: 'r0' })).toEqual([{ row: 'r2', parent: 'r0' }]);
		expect(moves(now, now)).toEqual([]);
	});

	it('takes rows off first, since what hung from them moves by that', () => {
		expect(moves(now, { r1: '', r2: 'r1', r3: 'r2' })).toEqual([{ row: 'r0', parent: null }]);
	});
});
