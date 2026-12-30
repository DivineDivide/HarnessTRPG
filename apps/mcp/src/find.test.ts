import { describe, expect, it } from 'vitest';
import type { RoomView, ViewField, ViewThing } from '../../web/worker/protocol';
import * as find from './find';

const field = (id: string, label: string, kind: string, more: object = {}) =>
	({ id, label, kind, value: '', ...more }) as unknown as ViewField;
const thing = (id: string, kind: string, name: string, parent?: string, fields: ViewField[] = []) =>
	({ id, kind, name, parent, fields, inside: true }) as unknown as ViewThing;

const kit = field('kit', 'Kit', 'table', {
	columns: [
		{ id: 'n', name: 'Name', kind: 'text' },
		{ id: 'use', name: 'Use', kind: 'button' }
	],
	value: ['Rope', 'Lamp', 'Lamp'].map((n, i) => ({ id: `r${i}`, cells: { n } }))
});
const bram = thing('bram', 'character', 'Bram', 'mill', [field('hp', '**HP**', 'number'), kit]);
const view = {
	room: 'room',
	things: [
		thing('room', 'room', 'Mill Creek', undefined, [field('turn', 'Turn', 'clock')]),
		thing('mill', 'scene', 'The mill', 'room'),
		bram,
		thing('ada', 'character', 'Ada', 'mill'),
		thing('bag1', 'backpack', 'Bag', 'bram'),
		thing('bag2', 'backpack', 'Bag', 'ada'),
		thing('coin1', 'item', 'Coin', 'bag1'),
		thing('coin2', 'item', 'Coin', 'bag1'),
		thing('hit', 'move', 'Hit', 'bram')
	]
} as unknown as RoomView;

describe('finding a thing', () => {
	it('takes a name, a path, or a part of the path, in any capitals', () => {
		for (const [name, id] of [
			['bram', 'bram'],
			['room', 'room'],
			['Bram/Bag', 'bag1'],
			['The mill/ada/bag', 'bag2'],
			['the mill/Bag', undefined],
			['id:coin2', 'coin2']
		] as const)
			if (id) expect(find.thing(view, name).id, name).toBe(id);
			else expect(() => find.thing(view, name)).toThrow('2 things are called the mill/Bag');
	});

	it('names each of those a name fits, so that one can be meant', () => {
		expect(() => find.thing(view, 'Bag')).toThrow(/The mill\/Bram\/Bag, The mill\/Ada\/Bag/);
		expect(() => find.thing(view, 'Coin')).toThrow(/id:coin1, id:coin2/);
		expect(() => find.thing(view, 'Ghost')).toThrow(/nothing called Ghost.*Mill Creek/);
	});
});

describe('finding a part of one', () => {
	it('takes a label without its marks, and a row by number or name', () => {
		expect(find.field(view, bram, 'hp').id).toBe('hp');
		expect(find.row(kit, 1).id).toBe('r0');
		expect(find.row(kit, 'rope').id).toBe('r0');
		expect(() => find.row(kit, 'Lamp')).toThrow('2 rows of Kit are called Lamp');
		expect(() => find.row(kit, 9)).toThrow(/no row 9. It has 3: 1 Rope/);
	});

	it('knows a row by the column called Name, wherever that stands, as the room does', () => {
		const gear = field('gear', 'Gear', 'table', {
			columns: [
				{ id: 't', name: 'Type', kind: 'text' },
				{ id: 'n', name: 'Name', kind: 'text' }
			],
			value: ['Dagger', 'Bow'].map((n, i) => ({ id: `r${i}`, cells: { t: 'Weapon', n } }))
		});
		expect(find.row(gear, 'dagger').id).toBe('r0');
		expect(() => find.row(gear, 'Weapon')).toThrow(
			'Gear has no row Weapon. It has 2: 1 Dagger, 2 Bow.'
		);
	});

	it('knows what a rule can hear, and refuses the rest', () => {
		const hears = (when: object) => find.cause(view, bram, when as Record<string, unknown>);
		expect(hears({ clock: 'Turn' })).toEqual({ tick: 'room!turn' });
		expect(hears({ press: 'Hit' })).toEqual({ press: 'hit!' });
		expect(hears({ press: 'Kit[Use]' })).toEqual({ press: 'bram!use' });
		expect(hears({ press: 'Bram!Kit[Use]' })).toEqual({ press: 'bram!use' });
		expect(hears({ arrives_within: 'The mill' })).toEqual({ press: 'mill!_in' });
		for (const when of [
			{},
			{ clock: 'HP' },
			{ press: 'Kit[Name]' },
			{ press: 'Ada' },
			{ rain: 'x' }
		])
			expect(() => hears(when), JSON.stringify(when)).toThrow();
		expect(() => hears({ press: 'Hit', clock: 'Turn' })).toThrow(/one thing/);
	});
});
