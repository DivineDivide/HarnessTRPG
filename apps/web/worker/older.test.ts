import type { Column, Doc, Field, Row } from 'engine/doc';
import { recast } from 'engine/formula';
import { parse } from 'engine/io';
import { describe, expect, it } from 'vitest';
import { fieldOf, valueOf } from './fields';
import { droppedBy, fromDoc, withPictures, type Left, type Older } from './older';
import { read } from './say';
import { signed } from './sheet';
import { writeSystem } from './system';
import { Table } from './table';
import showcase from './testing/showcase.json';
import type { Thing } from './tree';

const open = (older: Older) => {
	const table = Table.create(older.file, { id: 'gina', name: 'Gina' });
	const all = () => table.tree.all();
	const find = (name: string) => all().find((t) => t.name === name)!;
	return {
		table,
		find,
		held: (name: string) => table.tree.children(find(name).id),
		value: (name: string, label: string) => valueOf(fieldOf(find(name), label)!),
		answer: (name: string, label: string) =>
			fieldOf(
				table.view('gina').things.find((t) => t.name === name)!,
				label
			)!.value
	};
};
const said = (left: Left[]) => left.map(({ says }) => read(says));
const old = (doc: unknown) => fromDoc(parse(JSON.stringify(doc)), 'Old');

/** What a room's formulas, conditions, sources, followed rows and rules name that isn't there. */
function loose(things: Thing[]): string[] {
	const by = new Map(things.map((t) => [t.id, t]));
	const out: string[] = [];
	const check = (t: Thing, columns: readonly { id: string }[], id: string) => {
		const [thing, field] = id.split('!');
		if (field === undefined) {
			if (![...t.fields, ...columns].some((f) => f.id === thing)) out.push(`${t.name}: ${id}`);
		} else if (field === '' ? by.get(thing)?.kind !== 'move' : !on(by.get(thing), field))
			out.push(`${t.name}: ${id}`);
	};
	const on = (t: Thing | undefined, id: string) => t?.fields.some((f) => f.id === id);
	for (const t of things)
		for (const f of t.fields)
			for (const o of [f, ...(f.columns ?? [])]) {
				const names = (text: string) =>
					recast(signed(text).text, (m) => {
						if (m.k === 'ref') check(t, f.columns ?? [], m.id);
						return undefined;
					});
				for (const text of [o.formula, o.showIf]) if (text) names(text);
				if (o.from) check(t, [], signed(o.from).text);
				for (const r of o.rules ?? []) {
					for (const text of [r.if ?? '', ...r.then]) names(text);
					check(t, f.columns ?? [], 'tick' in r.when ? r.when.tick : r.when.press);
				}
				if (f.kind === 'table')
					for (const r of valueOf(f) as Row[]) if (r.link) check(t, [], signed(r.link.table).text);
			}
	return out;
}

describe('the showcase of the older sheet', () => {
	const older = fromDoc(parse(JSON.stringify(showcase)), 'Showcase');
	const room = open(older);

	it('plays on where it stood', () => {
		expect(room.value('Mira', 'HP')).toEqual({ cur: 7, max: 12 });
		expect(room.answer('Mira', 'Defense')).toBe('12');
		const [turn] = room.find('Showcase').fields;
		expect(turn).toMatchObject({ label: 'Turn', kind: 'clock', value: 1 });
		expect(room.value('Mira', 'Inventory')).toHaveLength(3);
		expect(room.table.about.templates!.map((t) => t.thing.name)).toEqual(['Basic']);
	});

	it('has a Move of its own on each sheet, where the button stood', () => {
		const moves = ['Mira', 'Bram'].map((n) => room.held(n).find((t) => t.name === 'Drink potion')!);
		expect(moves.map((m) => m.kind)).toEqual(['move', 'move']);
		expect(moves[0].id).not.toBe(moves[1].id);
		const button = showcase.characters[0].fields.find((f) => f.kind === 'button')!;
		expect(moves[0].spot).toEqual({ tab: button.tab, box: button.box });
		const press = (name: string) =>
			fieldOf(room.find(name), 'HP')!.rules!.flatMap((r) =>
				'press' in r.when ? r.when.press : []
			);
		expect([press('Mira'), press('Bram')]).toEqual(moves.map((m) => [`${m.id}!`]));
	});

	it('names nothing that is not there, and leaves nothing behind', () => {
		expect(loose(room.table.tree.all())).toEqual([]);
		const rules = room.table.tree.all().flatMap((t) => t.fields.flatMap((f) => f.rules ?? []));
		expect(rules).toHaveLength(4);
		expect(said(older.left)).toEqual([]);
	});
});

const box = { x: 0, y: 0, w: 240, h: 88 };

describe('older versions', () => {
	it('opens a version 1 file', () => {
		const older = old({
			version: 1,
			clocks: [{ id: 'k', name: '回合', now: 3 }],
			templates: [
				{
					id: 't',
					name: '唯心空洞',
					fields: [
						{ id: 'look', label: '外貌描述', kind: 'text' },
						{ id: 'hp', label: 'HP', kind: 'resource', box: { x: 0, y: 1, w: 4, h: 1 } }
					]
				}
			],
			characters: [
				{
					id: 'c',
					name: '以諾',
					template: 't',
					values: { look: '黑發藍瞳', hp: { cur: 3, max: 5 } },
					statuses: [{ id: 's', name: '慈悲', clock: 'k', since: 2, lasts: 2 }]
				}
			]
		});
		const room = open(older);
		expect(room.value('以諾', 'HP')).toEqual({ cur: 3, max: 5 });
		expect(room.value('以諾', '外貌描述')).toBe('黑發藍瞳');
		expect(room.value('以諾', 'Statuses')).toHaveLength(1);
		expect(room.value('Old', '回合')).toBe(3);
		expect(loose(room.table.tree.all())).toEqual([]);
	});

	it('opens a version 2 file, and says what of it was dropped', () => {
		const v2 = {
			version: 2,
			clocks: [
				{ id: 'turn', name: 'Turn', now: 7 },
				{
					id: 'round',
					name: 'Round',
					now: 1,
					rules: [{ id: 'r', when: { tick: 'turn' }, then: [] }]
				}
			],
			templates: [],
			characters: [
				{
					id: 'ash',
					name: 'Ash',
					tabs: [{ id: 'main', name: 'Main' }],
					fields: [
						{ id: 'hp', label: 'HP', kind: 'number', tab: 'main', box },
						{ id: 'left', label: 'Left', kind: 'formula', formula: '@turn - @hp', tab: 'main', box }
					],
					values: { hp: 5 },
					statuses: [{ id: '1', name: 'Poisoned', clock: 'turn', since: 5, lasts: 3 }]
				}
			],
			presets: [{ id: 'p', name: 'Poison', clock: 'turn', rules: [] }]
		};
		const room = open(old(v2));
		expect(room.answer('Ash', 'Left')).toBe('2');
		const [row] = room.value('Ash', 'Statuses') as Row[];
		expect(Object.values(row.cells)).toEqual(['Poisoned', 1]);
		expect(loose(room.table.tree.all())).toEqual([]);
		expect(said(droppedBy(v2))).toEqual(['The ready-made statuses.', 'The rules on clocks.']);
		expect(droppedBy(showcase)).toEqual([]);
	});
});

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

/** A file with one of all that an older sheet could hold. */
function full(): Doc {
	const tabs = [{ id: 'main', name: 'Main' }];
	const at = { tab: 'main', box };
	const text: Column = { id: 'name', name: 'Name', kind: 'text' };
	const number = (id: string, name: string): Column => ({ id, name, kind: 'number' });
	const place = (id: string): Field[] => [
		{ id: `${id}x`, label: 'X', kind: 'number', ...at },
		{ id: `${id}y`, label: 'Y', kind: 'number', ...at }
	];
	return {
		version: 3,
		clocks: [{ id: 'turn', name: 'Turn', now: 2 }],
		log: [{ id: 'l', at: 1, text: 'Mira is hit' }],
		templates: [
			{
				id: 'hero',
				name: 'Hero',
				tabs,
				fields: [
					{ id: 'go', label: 'Go', kind: 'button', ...at },
					{
						id: 'luck',
						label: 'Luck',
						kind: 'number',
						...at,
						rules: [
							{ id: 'a', when: { press: 'go' }, then: ['@luck += 1'] },
							{ id: 'b', when: { tick: 'turn' }, then: ['@luck -= 1'] }
						]
					},
					{ id: 'list', label: 'Talents', kind: 'entries', ...at }
				]
			}
		],
		characters: [
			{
				id: 'mira',
				name: 'Mira',
				tabs,
				fields: [
					...place('m'),
					{ id: 'odd id', label: 'Aim', kind: 'number', ...at },
					{ id: 'face', label: 'Picture', kind: 'image', ...at },
					{ id: 'hit', label: 'Hit', kind: 'button', ...at, showIf: '@{odd id} > 1' },
					{ id: 'sum', label: 'Sum', kind: 'formula', formula: '@{odd id} + @{gm!gold}', ...at },
					{ id: 'arm', label: 'Arm', kind: 'choice', from: 'gm!loot', ...at },
					{ id: 'aim2', label: 'Aim', kind: 'text', ...at },
					{ id: 'none', label: '', kind: 'text', ...at },
					{ id: 'cur', label: '{Curly}', kind: 'text', ...at },
					{
						id: 'talents',
						label: 'Talents',
						kind: 'entries',
						tab: 'main',
						box: { x: 0, y: 160, w: 240, h: 240 }
					},
					{ id: 'long', label: 'Long', kind: 'text', ...at },
					{ id: 'many', label: 'Many', kind: 'formula', formula: 'COUNTA(@talents)', ...at },
					{
						id: 'bag',
						label: 'Bag',
						kind: 'table',
						from: 'gm!loot',
						...at,
						columns: [text, { id: 'pic', name: 'Look', kind: 'image' }]
					}
				],
				values: {
					mx: 3,
					my: 2,
					'odd id': 4,
					face: PNG,
					arm: 'Axe',
					long: 'x'.repeat(20_001),
					talents: [
						{ name: 'Sharp', text: 'Sees much' },
						{ name: '', text: 'No name' }
					],
					bag: [
						{ id: 'r', cells: { name: 'Axe', pic: PNG }, link: { table: 'gm!loot', row: 'axe' } }
					]
				}
			},
			{
				id: 'gm',
				name: 'Keeper',
				hidden: true,
				tabs,
				fields: [
					{ id: 'gold', label: 'Gold', kind: 'number', ...at },
					{
						id: 'loot',
						label: 'Loot',
						kind: 'table',
						...at,
						columns: [text, number('w', 'Weight')]
					},
					{
						id: 'mobs',
						label: 'Mobs',
						kind: 'table',
						...at,
						columns: [text, number('ax', 'X'), number('ay', 'Y'), number('s', 'Size')]
					},
					{
						id: 'board',
						label: 'Fight',
						kind: 'board',
						across: 'X',
						down: 'Y',
						span: 'Size',
						from: 'gm!mobs',
						picture: PNG,
						tab: 'main',
						box: { x: 0, y: 0, w: 480, h: 480 }
					},
					{
						...{ id: 'places', label: 'Places', kind: 'table', ...at },
						columns: [text, { id: 'look', name: 'Look', kind: 'image' }]
					},
					{
						id: 'map',
						label: 'Town',
						kind: 'map',
						from: 'gm!places',
						parents: { inn: '', room: 'inn' },
						...at
					}
				],
				values: {
					gold: 6,
					loot: [{ id: 'axe', cells: { name: 'Axe', w: 2 } }],
					mobs: [
						{ id: 'ogre', cells: { name: 'Ogre', ax: 5, ay: 5, s: 2 } },
						{ id: 'rat', cells: { name: 'Rat' } }
					],
					places: [
						{ id: 'inn', cells: { name: 'Inn', look: 'https://example.org/inn.png' } },
						{ id: 'room', cells: { name: 'Room 3' } },
						{ id: 'well', cells: { name: 'Well' } }
					],
					map: 'room'
				}
			}
		]
	};
}

describe('the rules of an older sheet', () => {
	const tab = { tab: 'main', box };
	const button = { id: 'use', name: 'Use', kind: 'button' };
	const older = old({
		version: 3,
		clocks: [],
		templates: [],
		characters: [
			{
				...{ id: 'gm', name: 'Keeper', hidden: true, tabs: [{ id: 'main', name: 'Main' }] },
				fields: [
					{ id: 'gold', label: 'Gold', kind: 'number', ...tab },
					{ id: 'loot', label: 'Loot', kind: 'table', columns: [button], ...tab }
				],
				values: { gold: 6, loot: [{ id: 'axe', cells: {} }] }
			},
			{
				...{ id: 'bo', name: 'Bo', tabs: [{ id: 'main', name: 'Main' }] },
				fields: [
					{
						...{ id: 'luck', label: 'Luck', kind: 'number', ...tab },
						rules: [
							{
								id: 'a',
								when: { press: 'gm!use' },
								if: '@{gm!gold} > 5',
								then: ['', '@luck += @{gm!gold}']
							}
						]
					}
				],
				values: { luck: 1 }
			}
		]
	});

	it('read what the GM may, and hear a button in a row of another sheet', () => {
		const { table, find, value } = open(older);
		table.join('bob', 'Bob');
		const send = (m: object) => {
			table.handle('gina', m as never);
			table.settle();
		};
		send({ t: 'owner', id: find('Bo').id, owner: 'bob' });
		const [{ id: field, columns }] = find('Keeper').fields.filter((f) => f.label === 'Loot');
		send({ t: 'press', id: find('Keeper').id, field, row: 'axe', column: columns![0].id });
		expect(value('Bo', 'Luck')).toBe(7);
		expect(JSON.stringify(table.view('bob'))).not.toContain('Keeper');
	});
});

it('puts each picture where the site keeps it now, also in the text of a note', () => {
	const [was, now, same] = ['1', '2', '3'].map((x) => `/api/pictures/${x.repeat(64)}.png`);
	const room = (a: string) => ({
		format: 2 as const,
		thing: {
			kind: 'note' as const,
			name: 'Map',
			fields: { Picture: a, Text: `Here: ![](${a}) ![](${same}).` }
		}
	});
	expect(withPictures(room(was), new Map([[was, now]]))).toEqual(room(now));
});

describe('all an older sheet could hold', () => {
	const older = old(full());
	const kept = new Map([...older.pictures.keys()].map((word) => [word, '/api/pictures/a.png']));
	const room = open({ ...older, file: withPictures(older.file, kept) });

	it('keeps what is hidden the GM’s', () => {
		room.table.join('bob', 'Bob');
		expect(room.find('Keeper')).toMatchObject({ seen: [], owner: 'GM' });
		expect(JSON.stringify(room.table.view('bob'))).not.toMatch(/Keeper|Fight|Town|Ogre/);
	});

	it('goes on meaning the same', () => {
		// The list of talents itself is no more, which is said.
		expect(loose(room.table.tree.all())).toEqual(['Mira: talents']);
		expect(room.answer('Mira', 'Sum')).toBe('10');
		const arm = fieldOf(
			room.table.view('gina').things.find((t) => t.name === 'Mira')!,
			'Arm'
		)!;
		expect(arm.options).toEqual(['Axe']);
		const [hero] = room.table.about.templates!;
		const luck = (hero.thing.fields as Field[]).find((f) => f.label === 'Luck')!;
		const turn = room.find('Old');
		expect(luck.rules!.map((r) => r.when)).toEqual([
			{ press: `${hero.thing.holds![0].id}!` },
			{ tick: `${turn.id}!${turn.fields[0].id}` }
		]);
	});

	it('follows the row that was taken from another table', () => {
		const { table } = room;
		const loot = fieldOf(room.find('Keeper'), 'Loot')!;
		const at = { id: room.find('Keeper').id, field: loot.id };
		table.handle('gina', {
			t: 'cell',
			...at,
			row: 'axe',
			column: 'name',
			text: 'Hatchet'
		} as never);
		table.changes();
		table.settle();
		expect((room.value('Mira', 'Bag') as Row[])[0].cells.name).toBe('Hatchet');
	});

	it('sets a board as a scene, with what stood on it in its square', () => {
		expect(room.held('Fight').map((t) => [t.name, t.kind, t.x, t.y])).toEqual([
			['Mira', 'character', 2, 1],
			['Ogre', 'item', 4, 4],
			['Rat', 'item', undefined, undefined]
		]);
		expect(room.value('Ogre', 'Size')).toBe(2);
		expect(room.value('Fight', 'Columns')).toBe(10);
		expect(room.value('Fight', 'Picture')).toBe('/api/pictures/a.png');
	});

	it('sets a map as scenes inside scenes', () => {
		expect(room.held('Town').map((t) => [t.name, t.kind, t.x === undefined])).toEqual([
			['Inn', 'scene', false],
			['Well', 'scene', true]
		]);
		expect(room.held('Inn').map((t) => t.name)).toEqual(['Room 3']);
	});

	it('makes a note of each entry, where the list stood', () => {
		const notes = room.held('Mira').filter((t) => t.kind === 'note');
		expect(notes.map((t) => [t.name, valueOf(t.fields[0])])).toEqual([
			['Sharp', 'Sees much'],
			['Talents', 'No name']
		]);
		expect(notes.map((t) => t.spot!.box)).toEqual([
			{ x: 0, y: 160, w: 240, h: 112 },
			{ x: 0, y: 280, w: 240, h: 112 }
		]);
	});

	it('takes its pictures out, each once', () => {
		expect([...older.pictures.values()]).toEqual([PNG]);
		expect(JSON.stringify(older.file)).not.toContain('data:');
		expect(room.value('Mira', 'Picture')).toBe('/api/pictures/a.png');
		expect((room.value('Mira', 'Bag') as Row[])[0].cells.pic).toBe('/api/pictures/a.png');
	});

	it('says what stays behind, and why', () => {
		const on = older.left.map(({ on, says }) => `${on}: ${read(says)}`);
		expect(on.sort()).toMatchInlineSnapshot(`
			[
			  "character: Aim on Mira is called Aim 2 here.",
			  "character: Long on Mira: all past its first 20000 letters.",
			  "character: Many on Mira names Talents, which stays behind.",
			  "character: {Curly} on Mira is called (Curly) here.",
			  "move: Hit on Mira: a Move always shows, so its condition is on its dice.",
			  "note: Talents on Mira: each entry is a note now, and the list’s own name stays behind.",
			  "rest: The log.",
			  "scene: Fight on Keeper: the numbers X, Y stay as they are, and what read them reads the token’s square.",
			  "scene: Town on Keeper: where the group stood on it.",
			  "template: Talents on the template Hero: it has no place on one here.",
			]
		`);
	});
});

describe('a board and a map that rules heard', () => {
	const tab = { tab: 'main', box };
	const number = (id: string, label: string, more = {}) => ({
		...{ id, label, kind: 'number', ...tab },
		...more
	});
	const text = { id: 'name', name: 'Name', kind: 'text' };
	const goblin = (id: string, x: number) => ({
		...{ id, name: `Goblin ${id}`, tabs: [{ id: 'main', name: 'Main' }] },
		fields: [
			number('x', 'X'),
			number('y', 'Y'),
			number('hp', 'HP', {
				rules: [
					{
						id: 'hit',
						when: { press: 'gm!board' },
						if: '@{gm!board} = "Goblin a"',
						then: ['@hp -= 1']
					},
					{ id: 'step', when: { press: 'gm!map' }, then: ['@x += 2'] }
				]
			}),
			{ id: 'far', label: 'Far', kind: 'formula', formula: 'ABS(@x-@{a!x}) & @{gm!map}', ...tab }
		],
		values: { x, y: 2, hp: 5 }
	});
	const room = open(
		old({
			version: 3,
			clocks: [],
			templates: [],
			characters: [
				{
					...{ id: 'gm', name: 'Keeper', tabs: [{ id: 'main', name: 'Main' }] },
					fields: [
						{ id: 'board', label: 'Fight', kind: 'board', across: 'X', down: 'Y', ...tab },
						{
							...{ id: 'places', label: 'Places', kind: 'table', ...tab },
							columns: [text, { id: 'look', name: 'Look', kind: 'image' }]
						},
						{
							id: 'map',
							label: 'Town',
							kind: 'map',
							from: 'gm!places',
							parents: { inn: '' },
							...tab
						}
					],
					values: {
						places: [{ id: 'inn', cells: { name: 'Inn', look: 'https://example.org/inn.png' } }]
					}
				},
				goblin('a', 2),
				goblin('b', 6)
			]
		})
	);
	const does = (m: object) => {
		room.table.handle('gina', m as never);
		room.table.changes();
		room.table.settle();
	};
	const far = () =>
		fieldOf(
			room.table.view('gina').things.find((t) => t.name === 'Goblin b')!,
			'Far'
		)!.value;

	it('runs them when a token is marked and when the group arrives', () => {
		expect(far()).toBe('4');
		const [a, b] = ['Goblin a', 'Goblin b'].map((n) => room.find(n));
		does({ t: 'mark', id: b.id, on: true });
		expect([room.value('Goblin a', 'HP'), room.value('Goblin b', 'HP')]).toEqual([5, 5]);
		does({ t: 'mark', id: a.id, on: true });
		expect([room.value('Goblin a', 'HP'), room.value('Goblin b', 'HP')]).toEqual([4, 4]);
		does({ t: 'go', id: room.find('Inn').id });
		expect(room.held('Fight').map((t) => t.x)).toEqual([3, 5]);
		does({ t: 'move', id: a.id, to: room.find('Fight').id, x: 1, y: 1 });
		expect(far()).toBe('4Inn');
	});
});

describe('a map of no places', () => {
	const tab = { tab: 'main', box };
	const tabs = [{ id: 'main', name: 'Main' }];
	const name = { id: 'name', name: 'Name', kind: 'text' };
	const upgrades = (more: object = {}) => ({
		...{ id: 'map', label: 'Upgrades', kind: 'map', from: 'gm!perks', ...tab },
		parents: { 'a b': '', '2': 'a b', '3': '2', gone: '2' },
		...more
	});
	const doc = (map: object = {}, bag: object[] = []) => ({
		version: 3,
		clocks: [],
		templates: [{ id: 'basic', name: 'Basic', tabs, fields: [upgrades()] }],
		characters: [
			{
				...{ id: 'gm', name: 'Keeper', tabs },
				fields: [{ id: 'perks', label: 'Perks', kind: 'table', columns: [name], ...tab }],
				values: {
					perks: [
						{ id: 'a b', cells: { name: 'Core' } },
						{ id: '2', cells: { name: 'Shield' } },
						{ id: '3', cells: {} },
						{ id: '4', cells: { name: 'Lens' } }
					]
				}
			},
			{
				...{ id: 'mira', name: 'Mira', tabs },
				fields: [
					upgrades(map),
					{ id: 'line', label: 'Line', kind: 'formula', formula: '"Has "&@map', ...tab },
					{
						...{ id: 'picks', label: 'Picks', kind: 'number', ...tab },
						rules: [{ id: 'count', when: { press: 'map' }, then: ['@picks += 1'] }]
					},
					...bag
				],
				values: { map: 'a b', picks: 0 }
			}
		]
	});
	const treeOf = (room: ReturnType<typeof open>) =>
		fieldOf(
			room.table.view('gina').things.find((t) => t.name === 'Mira')!,
			'Upgrades'
		)!;
	const drawn = (room: ReturnType<typeof open>) => {
		const { nodes, loose, value } = treeOf(room);
		const called = (id: string | null) => nodes!.find((n) => n.id === id)?.name;
		return [
			nodes!.map((n) => [n.name, called(n.parent)]),
			loose!.map((n) => n.name),
			called(value as string)
		];
	};
	const whole = [
		[
			['Core', undefined],
			['Shield', 'Core'],
			['', 'Shield']
		],
		['Lens'],
		'Core'
	];

	it('stays on its sheet as a tree, with what was picked', () => {
		const older = old(doc());
		const room = open(older);
		expect(drawn(room)).toEqual(whole);
		expect(room.table.tree.all().filter((t) => t.kind === 'scene')).toEqual([]);
		expect(fieldOf(room.find('Mira'), 'Upgrades')).toMatchObject({
			kind: 'tree',
			tab: 'main',
			box
		});
		expect(said(older.left)).toEqual([]);
		expect(loose(room.table.tree.all())).toEqual([]);
	});

	it('is read by formulas and heard by rules as it was', () => {
		const room = open(old(doc()));
		expect(room.answer('Mira', 'Line')).toBe('Has Core');
		const { id } = room.find('Mira');
		const row = treeOf(room).nodes!.find((n) => n.name === 'Shield')!.id;
		room.table.handle('gina', { t: 'node', id, field: treeOf(room).id, row });
		room.table.changes();
		room.table.settle();
		expect([room.answer('Mira', 'Line'), room.value('Mira', 'Picks')]).toEqual(['Has Shield', 1]);
	});

	it('is the same in a file of that room', () => {
		const { table } = open(old(doc()));
		const file = writeSystem(table.tree, table.about.dice);
		expect(drawn(open({ file, left: [], pictures: new Map() }))).toEqual(whole);
	});

	it('is on a template too, where its table is still found', () => {
		const { file } = old(doc());
		const [field] = file.templates![0].fields as Record<string, unknown>[];
		expect(field).toMatchObject({ kind: 'tree', label: 'Upgrades' });
		expect(field.from).toBe(`{GM}${file.room.holds![0].id}!perks`);
		expect(field).not.toHaveProperty('value');
	});

	it('has nothing picked when that row is gone, and draws nothing without its table', () => {
		const lost = doc();
		lost.characters[1].values = { map: 'gone', picks: 0 } as never;
		expect(treeOf(open(old(lost))).value).toBe('');
		const bare = open(old(doc({ from: undefined })));
		expect(treeOf(bare)).toMatchObject({ kind: 'tree', value: '' });
	});

	it('has a name here when it had none, which its sheet goes on not showing', () => {
		const [mine] = open(old(doc({ label: '' }))).find('Mira').fields;
		expect(mine).toMatchObject({ kind: 'tree', label: "Tree of a table's rows", hideLabel: true });
	});

	it('is scenes once a table follows it, which is what a map of places is for', () => {
		const here = { id: 'here', label: 'Here', kind: 'table', columns: [name], ...tab };
		const room = open(old(doc({}, [{ ...here, follows: 'mira!map' }])));
		expect(room.find('Upgrades').kind).toBe('scene');
	});
});

describe('a sheet past what a thing holds', () => {
	it('leaves the last fields and says which, and what names them', () => {
		const doc = full();
		const [mira] = doc.characters;
		const at = { tab: 'main', box };
		for (let i = 0; i < 200; i++)
			mira.fields.push({ id: `f${i}`, label: `Skill ${i}`, kind: 'number', ...at });
		mira.fields[4] = { ...mira.fields[4], showIf: '@f199 > 1' };
		const { file, left } = old(doc);
		expect(() => open({ file, left, pictures: new Map() })).not.toThrow();
		const past = said(left).find((line) => line.startsWith('Mira holds at most 200 fields'))!;
		expect(past).toMatch(/, Skill 198, Skill 199\.$/);
		expect(said(left)).toContain('Hit on Mira names Skill 199, which stays behind.');
	});
});
