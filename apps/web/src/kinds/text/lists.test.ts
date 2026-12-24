import { describe, expect, it } from 'vitest';
import type { ViewField, ViewThing } from '../../../worker/protocol';
import { indexOf, tablesFor } from './lists';

const table = (label: string, names: unknown[], more: object = {}) =>
	({
		...{ id: label, label, kind: 'table' },
		columns: [
			{ id: 'use', name: 'Use', kind: 'button' },
			{ id: 'n', name: 'Name', kind: 'text' }
		],
		value: names.map((n, i) => ({ id: `r${i}`, cells: { n }, ...more }))
	}) as unknown as ViewField;
const thing = (id: string, name: string, ...fields: ViewField[]) =>
	({ id, name, fields }) as unknown as ViewThing;
const room = [
	thing('bo', 'Bo', table('**Kit**', ['Rope', 'Rope', '', 'Lamp', '{odd}', 'two\nlines'])),
	thing('k', 'Keeper', table('Weapons', ['Bow', 7]), table('Secret', ['Doom'], { off: ['n'] })),
	thing('s1', 'Shop', table('Goods', ['Nail'])),
	thing('s2', 'Shop', table('Goods', ['Hat'])),
	thing('n', 'Note', { id: 'hp', label: 'HP', kind: 'number', value: 3 } as ViewField)
];

describe('the lists a text can name', () => {
	const named = tablesFor(() => indexOf(room), 'bo');

	it('are tables on its own thing, and on others by their names', () => {
		expect(named('kit')).toEqual(['Rope', 'Lamp']);
		expect(named(' BO ! Kit ')).toEqual(['Rope', 'Lamp']);
		expect(named('Keeper!weapons')).toEqual(['Bow', '7']);
		expect(tablesFor(() => indexOf(room), 'k')('Weapons')).toEqual(['Bow', '7']);
	});

	it('are none where nothing, or more than one thing, is called that', () => {
		for (const ref of ['Weapons', 'k!Weapons', 'Ghost!Weapons', 'Note!HP', 'HP', 'Shop!Goods', ''])
			expect(named(ref), ref).toBeUndefined();
	});

	it('leave out a name that its condition hides', () => {
		expect(named('Keeper!Secret')).toEqual([]);
	});
});
