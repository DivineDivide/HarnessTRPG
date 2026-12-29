import { describe, expect, it } from 'vitest';
import type { ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';
import { brief, causeOf, causes, drivenBy, example, hints, rolling, whenOf } from './hint';

const thing = (id: string, name: string, kind: string, more: object = {}) =>
	({ id, name, kind, parent: 'room', inside: true, fields: [], ...more }) as unknown as ViewThing;

const turn = { id: 'turn', label: 'Turn', kind: 'clock', value: 1 };
const bag = {
	id: 'bag',
	label: 'Bag',
	kind: 'table',
	columns: [
		{ id: 'name', name: 'Name', kind: 'text' },
		{ id: 'qty', name: 'Qty', kind: 'number', rules: [{ when: { press: 'eat' }, then: [''] }] },
		{ id: 'eat', name: 'Eat', kind: 'button' }
	],
	value: []
};
const hp = { id: 'hp', label: '**HP**', kind: 'number', value: 7 };
const heard = { ...hp, rules: [{ when: { tick: 'room!turn' }, then: ['@hp -= 1'] }] };

const mira = thing('mira', 'Mira', 'character', { fields: [heard, bag] });
const drink = thing('drink', 'Drink', 'move', { parent: 'mira' });
const bo = thing('bo', 'Bo', 'character', { fields: [hp] });
const all = [
	thing('room', 'Cellar', 'room', { parent: undefined, fields: [turn] }),
	mira,
	drink,
	bo
];
const game = {
	things: new Map(all.map((t) => [t.id, t])),
	conn: { view: { room: 'room' } }
} as unknown as Game;

describe('what a press says it does', () => {
	const eats = { on: 'mira', field: 'bag', column: 'qty', if: '@qty>0', then: ['@qty -= 1'] };

	it('names what is not the presser’s own, and tells unreadable rules by what they change', () => {
		const rules = [
			{ on: 'mira', field: 'hp', then: ['@hp += 1d6', '@hp -= 1'] },
			{ on: 'bo', field: 'hp', then: ['@hp -= 1'] },
			{ on: 'bo', field: 'hp' }
		];
		expect(hints(game, drink, rules)).toEqual([
			'HP += 1d6; HP -= 1',
			'Bo: HP -= 1',
			'Bo: HP changes'
		]);
	});

	it('names a column’s table, but not to a button in the same row', () => {
		expect(hints(game, drink, [eats])).toEqual(['Bag: Qty -= 1 (if Qty>0)']);
		expect(hints(game, mira, [eats], 'bag')).toEqual(['Qty -= 1 (if Qty>0)']);
	});

	it('leaves out what this page was never sent', () => {
		expect(hints(game, drink, [{ on: 'gone', field: 'hp' }])).toEqual([]);
	});
});

describe('what a press comes to, in brief', () => {
	const fates = `@omens = ${Array(4).fill('MID("-o+",1dF+2,1)').join('&')}`;
	const cast = { on: 'wren', field: 'omens', then: [fates, '@omens = @omens&" = "&@sum'] };
	const boon = { on: 'wren', field: 'boons', then: ['@boons = 1-@boons'] };
	const wren = thing('wren', 'Wren', 'character', {
		fields: [
			{ id: 'omens', label: 'Omens', kind: 'text', value: '' },
			{ id: 'boons', label: 'Boons', kind: 'number', value: 0 }
		]
	});
	const move = thing('cast', 'Cast', 'move', { parent: 'wren' });
	const at = { ...game, things: new Map([...game.things, ['wren', wren]]) } as Game;

	it('counts the dice a rule writes into a text, and names the result', () => {
		expect(brief(at, move, [cast], { result: '{Sum}' })).toEqual(['Rolls 4dF', 'Result: Sum']);
		expect(rolling([cast])).toBe(true);
	});

	it('is no roll where a rule only switches', () => {
		expect(brief(at, move, [boon])).toEqual(['Boons changes']);
		expect(rolling([boon])).toBe(false);
	});

	it('says what changes and leaves out by how much', () => {
		const hurt = { on: 'bo', field: 'hp', if: '1d6>3', then: ['@hp -= 1d6+(@hp)d4kh1', '@hp -='] };
		expect(brief(at, move, [hurt, boon], { dice: '1d20+{HP}' })).toEqual([
			'Rolls 1d20+{HP}, 2d6, (HP)d4kh1',
			'Bo: HP changes',
			'Boons changes'
		]);
	});

	it('names a column’s table, but not to a button in the same row', () => {
		const eats = { on: 'mira', field: 'bag', column: 'qty', then: ['@qty -= 1'] };
		expect(brief(game, drink, [eats])).toEqual(['Bag: Qty changes']);
		expect(brief(game, mira, [eats], { table: 'bag' })).toEqual(['Qty changes']);
	});

	it('tells nothing of dice this person may not read', () => {
		const rules = [{ on: 'wren', field: 'omens' }];
		expect(brief(at, move, rules)).toEqual(['Omens changes']);
		expect(rolling(rules)).toBe(false);
	});
});

describe('what a rule may hear, and what hears it', () => {
	it('offers its own Moves and buttons first, by the ids a rule keeps', () => {
		const offered = causes(game, mira).map((o) => [o.value, o.label]);
		expect(offered).toEqual([
			['press eat', 'Eat in Bag'],
			['press drink!', 'Drink'],
			['tick room!turn', 'Turn']
		]);
		const others = causes(game, bo).map((o) => [o.value, o.label]);
		expect(others).toContainEqual(['press mira!eat', 'Eat in Mira: Bag']);
		expect(others).toContainEqual(['press drink!', 'Drink (Mira)']);
		for (const [value] of [...offered, ...others]) expect(causeOf(whenOf(value))).toBe(value);
	});

	it('offers a tree to whoever is sent its rows', () => {
		const path = { id: 'path', label: 'Path', kind: 'tree', value: '' };
		const [open, shut] = [{ ...path, nodes: [] }, path].map((f) =>
			thing('ada', 'Ada', 'character', { fields: [f] })
		);
		const offered = (ada: ViewThing, to: ViewThing) => {
			const things = new Map([...game.things, ['ada', ada]]);
			return causes({ ...game, things } as Game, to).map((o) => [o.value, o.label]);
		};
		expect(offered(open, open)).toContainEqual(['press path', 'Path']);
		expect(offered(open, bo)).toContainEqual(['press ada!path', 'Ada: Path']);
		expect(offered(shut, bo)).toEqual(causes(game, bo).map((o) => [o.value, o.label]));
	});

	it('lists what a clock or a button drives', () => {
		const room = game.things.get('room')!;
		expect(drivenBy(game, room, room.fields[0]).map((x) => x.label)).toEqual(['Mira: HP']);
		const table = mira.fields[1];
		expect(drivenBy(game, mira, table, 'eat').map((x) => x.label)).toEqual(['Bag: Qty']);
	});

	it('starts an example with the field’s own name', () => {
		const known = [{ id: 'st', label: 'Bad things', kind: 'table' as const }];
		const field = { id: 'st', label: 'Bad things', kind: 'table' } as never;
		expect(example(field, known)).toBe('[Bad things] += "Poison"');
	});
});
