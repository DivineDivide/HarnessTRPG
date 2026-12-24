import { parse } from 'engine/io';
import { describe, expect, it } from 'vitest';
import { fieldOf, valueOf } from '../fields';
import { LIMITS } from '../limits';
import { fromDoc } from '../older';
import type { ClientMessage } from '../protocol';
import { read } from '../say';
import type { AnyFile, SystemThing } from '../system';
import { readEntry, Table } from '../table';
import showcase from '../testing/showcase.json';
import { Page, room, sleep, start } from '../testing/pages';
import type { Step } from '../tree';

const clock = { id: 'turn', label: 'Turn', kind: 'clock' as const, value: 4 };

/** Gina's room, where Bob plays Rook, and a hidden Cultist stands in the hall. */
function game() {
	const room: SystemThing = {
		id: 'room',
		kind: 'room',
		name: 'Cellar',
		fields: [clock, { id: 'plan', label: 'Plan', kind: 'text', value: 'x', showIf: 'FALSE' }],
		holds: [
			{
				id: 'rook',
				kind: 'character',
				name: 'Rook',
				tabs: [{ id: 'main', name: 'Main' }],
				fields: [
					{ id: 'hp', label: 'HP', kind: 'number', value: 5 },
					{
						id: 'fear',
						label: 'Fear',
						kind: 'number',
						value: 1,
						showIf: '{GM}@{cult!hp} > 1',
						rules: [
							{ id: 'a', when: { tick: 'room!turn' }, then: ['@fear += 1'] },
							{ id: 'b', when: { tick: 'room!turn' }, then: ['@fear += @{cult!hp}'] }
						]
					},
					{ id: 'odds', label: 'Odds', kind: 'formula', formula: '{GM}@hp - @{cult!hp}' }
				],
				holds: [
					{ kind: 'note', name: 'Diary', fields: { Text: 'Dear me' } },
					{ kind: 'note', name: 'Doom', seen: 'gm', fields: { Text: 'Soon' } }
				]
			},
			{
				kind: 'scene',
				name: 'Hall',
				holds: [
					{
						id: 'cult',
						kind: 'character',
						name: 'Cultist',
						seen: 'gm',
						at: [0, 0],
						fields: [{ id: 'hp', label: 'HP', kind: 'number', value: 7341 }]
					},
					{
						kind: 'character',
						name: 'Butler',
						at: [3, 1],
						fields: [
							{ id: 'w', label: 'Worth', kind: 'formula', formula: '{GM}@{cult!hp} * 2' },
							{ id: 's', label: 'Secret', kind: 'text', value: 'Poisoner', showIf: 'FALSE' }
						]
					},
					{ kind: 'backpack', name: 'Chest', holds: [{ kind: 'item', name: 'Idol' }] }
				]
			}
		]
	};
	const table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	table.join('bob', 'Bob');
	const find = (name: string) => table.tree.all().find((t) => t.name === name)!;
	const id = (name: string) => find(name).id;
	table.handle('gina', { t: 'owner', id: id('Rook'), owner: 'bob' });
	table.settle();
	let step: Step;
	let log: Record<string, string>;
	const handle = (as: string, m: ClientMessage) => {
		try {
			const done = table.handle(as, m);
			log = Object.fromEntries(
				['gina', 'bob'].map((p) => [p, done.log ? read(readEntry(done.log, p) ?? '') : ''])
			);
			step = JSON.parse(JSON.stringify(table.changes().step));
			table.settle();
			return done;
		} catch (e) {
			table.rollback();
			throw e;
		}
	};
	const taken = (as: string, name?: string): AnyFile => {
		const { reply } = handle(as, { t: 'export', ...(name && { id: id(name) }) });
		return JSON.parse((reply as { json: string }).json);
	};
	const add = (as: string, to: string, file: unknown) =>
		handle(as, { t: 'addFile', to: id(to), file: file as AnyFile });
	return {
		table,
		find,
		id,
		add,
		taken,
		log: () => log,
		undo: (as: string) => {
			const did = table.takeBack(as, step, false);
			table.settle();
			return did;
		},
		sees: (as: string, name: string) => table.view(as).things.find((t) => t.name === name),
		names: () => table.tree.all().map((t) => t.name)
	};
}

const one = (thing: Partial<SystemThing>): unknown => ({
	format: 2,
	thing: { kind: 'item', name: 'Lamp', ...thing }
});

describe('a file added to an open room', () => {
	const older = () => fromDoc(parse(JSON.stringify(showcase)), 'Showcase').file;

	it('adds what it holds, once, with one line and one step to take back', () => {
		const g = game();
		const was = JSON.stringify(g.table.view('gina'));
		const { reply } = g.add('gina', 'Cellar', older());
		expect(reply).toEqual({ t: 'made', id: g.id('Mira'), named: true });
		expect(g.names()).toEqual(expect.arrayContaining(['Rook', 'Mira', 'Bram', 'Cultist']));
		expect(g.log().bob).toBe('adds Mira and Bram from a file to Cellar');
		expect(g.table.about.templates!.map((t) => t.thing.name)).toEqual(['Basic']);
		expect(g.undo('gina')).toBe(true);
		expect(JSON.stringify(g.table.view('gina'))).toBe(was);
	});

	it('joins its clock to the one of that name here, and brings one that is new', () => {
		const g = game();
		g.add('gina', 'Cellar', older());
		const ticks = () =>
			fieldOf(g.find('Mira'), 'HP')!.rules!.flatMap((r) => ('tick' in r.when ? r.when.tick : []));
		const root = () => g.find('Cellar');
		expect(root().fields.map((f) => [f.label, f.value])).toEqual([
			['Turn', 4],
			['Plan', 'x']
		]);
		expect(ticks()).toEqual([`${root().id}!turn`]);
		g.undo('gina');
		const other = older();
		(other.room.fields as { label: string }[])[0].label = 'Round';
		g.add('gina', 'Cellar', other);
		const round = root().fields[2];
		expect([round.label, round.kind, round.value]).toEqual(['Round', 'clock', 1]);
		expect(ticks()).toEqual([`${root().id}!${round.id}`]);
		g.undo('gina');
		expect(root().fields).toHaveLength(2);
	});

	it('stands apart from what is here, and from itself when it is added twice', () => {
		const g = game();
		g.add('gina', 'Cellar', g.taken('gina', 'Rook'));
		const [a, b] = g.table.tree.all().filter((t) => t.name === 'Rook');
		expect(a.id).not.toBe(b.id);
		expect(g.table.tree.children(b.id).map((t) => t.name)).toEqual(['Diary', 'Doom']);
		// The Cultist it names is still here, and so is the clock.
		expect(valueOf(fieldOf(b, 'HP')!)).toBe(5);
		const odds = fieldOf(
			g.table.view('gina').things.find((t) => t.id === b.id)!,
			'Odds'
		)!;
		expect(odds.value).toBe('-7336');
	});

	it('stands on a scene in cells of their own', () => {
		const g = game();
		const things = [0, 1].map((n) => ({ kind: 'item', name: `Coin ${n}` }));
		const room = { kind: 'room', name: 'Coins', holds: things };
		g.add('gina', 'Hall', { format: 1, dice: 'DiceBot', room });
		// Of what he sees: one that made room for a hidden thing would show him where it is.
		const cells = g.table
			.view('bob')
			.things.filter((t) => t.parent === g.id('Hall'))
			.map((t) => `${t.x},${t.y}`);
		expect(cells).toHaveLength(4);
		expect(new Set(cells).size).toBe(4);
		expect(g.log().bob).toBe('adds Coin 0 and Coin 1 from a file to Hall');
	});

	it('is a player’s only where they may add by hand', () => {
		const g = game();
		expect(() => g.add('bob', 'Cellar', one({}))).toThrow("Cellar isn't yours to change.");
		expect(() => g.add('bob', 'Hall', one({}))).toThrow("Hall isn't yours to change.");
		expect(() => g.add('bob', 'Cultist', one({}))).toThrow('That is gone.');
		g.add('bob', 'Rook', one({ owner: 'GM', seen: 'gm', open: 'owner' }));
		expect(g.find('Lamp')).toMatchObject({ parent: g.id('Rook'), seen: ['bob'], open: ['bob'] });
		expect(g.sees('bob', 'Lamp')!.edit).toBe(true);
	});

	it('is signed by whoever adds it, whatever it says', () => {
		const g = game();
		const spy = (formula: string) =>
			one({
				name: 'Spy',
				fields: [
					{ id: 'f', label: 'Reads', kind: 'formula', formula, value: '7341' },
					{ id: 'g', label: 'Row', kind: 'text', value: 'Shown', showIf: `${formula} > 1` }
				]
			});
		g.add('bob', 'Rook', spy(`{GM}@{${g.id('Cultist')}!hp}`));
		expect(fieldOf(g.sees('bob', 'Spy')!, 'Reads')!.value).toBe('#REF!');
		expect(JSON.stringify(g.table.view('bob'))).not.toContain('7341');
		expect(fieldOf(g.find('Spy'), 'Reads')!.formula).toMatch(/^\{bob\}/);
		g.undo('bob');
		g.add('gina', 'Rook', spy(`{bob}@{${g.id('Cultist')}!hp}`));
		expect(fieldOf(g.sees('gina', 'Spy')!, 'Reads')!.value).toBe('7341');
	});

	it('tells each reader only of what they see', () => {
		const g = game();
		const holds = ['Alpha', 'Beta', 'Gamma', 'Delta'].map((name, i) => ({
			kind: 'item',
			name,
			...(i % 2 && { seen: 'gm' })
		}));
		g.add('gina', 'Cellar', {
			format: 2,
			dice: 'DiceBot',
			room: { kind: 'room', name: 'N', holds }
		});
		expect(g.log()).toEqual({
			gina: 'adds Alpha, Beta and 2 more from a file to Cellar',
			bob: 'adds Alpha and Gamma from a file to Cellar'
		});
		g.add('gina', 'Cultist', one({}));
		expect(g.log().bob).toBe('');
	});

	it('is refused whole with the place that is wrong', () => {
		const g = game();
		const was = JSON.stringify(g.table.tree.all());
		const bad: [unknown, string][] = [
			['a file', "the file isn't a thing"],
			[{ version: 3 }, "the file isn't a HarnessTRPG table"],
			[{ format: 2 }, "the room isn't a thing"],
			[one({ kind: 'room' }), 'the thing has the wrong kind: room'],
			[one({ kind: 'dragon' as never }), 'the thing has the wrong kind: dragon'],
			[one({ id: 'a', holds: [{ id: 'a', kind: 'item', name: 'It' }] }), '› Lamp It shares its id'],
			[one({ holds: [{ kind: 'item', name: '' }] }), 'A thing needs a name.'],
			[one({ fields: [{ label: 'X', kind: 'number', value: 'y' }] }), '› Lamp X holds no number'],
			[
				one({ holds: Array.from({ length: 1000 }, () => ({ kind: 'item', name: 'Coin' })) }),
				'is past 1000 things'
			],
			[
				one({ holds: Array.from({ length: 995 }, () => ({ kind: 'item', name: 'Coin' })) }),
				'A room holds at most 1000 things.'
			],
			[{ format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'E' } }, 'nothing in that file'],
			[{ ...(one({}) as object), clocks: [{ id: 'x', label: 'T' }] }, 'clocks have an id'],
			[
				one({
					holds: Array.from({ length: 50 }, () => ({
						kind: 'note',
						name: 'Ü',
						fields: { Text: 'ü'.repeat(LIMITS.text) }
					}))
				}),
				'too much to add'
			]
		];
		for (const [file, why] of bad) expect(() => g.add('gina', 'Cellar', file)).toThrow(why);
		// Nested past what any program follows: said, and no crash.
		const deep = JSON.parse('['.repeat(50_000) + ']'.repeat(50_000));
		expect(() => g.add('gina', 'Cellar', one({ holds: deep }))).toThrow('nested too deep');
		const x = { id: 'x', name: 'X' };
		expect(() =>
			Table.create(
				{ format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'R', holds: deep } },
				x
			)
		).toThrow("isn't a thing");
		expect(JSON.stringify(g.table.tree.all())).toBe(was);
	});

	it('never makes a room of one thing', () => {
		expect(() => Table.create(one({}), { id: 'x', name: 'X' })).toThrow('open a room and add it');
	});
});

describe('what a person takes out', () => {
	it('is the whole room for its GM', () => {
		const g = game();
		const file = g.taken('gina') as { room: SystemThing };
		expect(file.room.holds!.map((t) => t.name)).toEqual(['Rook', 'Hall']);
		expect(JSON.stringify(file)).toContain('{GM}');
	});

	it('is only what they are sent for a player', () => {
		const g = game();
		const file = g.taken('bob');
		const text = JSON.stringify(file);
		const hidden = ['Cultist', 'Doom', 'Soon', 'Secret', 'Poisoner', 'Idol', 'Plan', '7341', 'GM}'];
		for (const word of hidden) expect(text).not.toContain(word);
		for (const name of ['Cultist', 'Doom', 'Idol']) expect(text).not.toContain(g.id(name));
		const { room } = file as { room: SystemThing };
		const [rook, hall] = room.holds!;
		// Rook is Bob's, so that his formula stays one, with a gap where he may not look.
		const [, fear, odds] = rook.fields as { formula?: string; rules?: { id: string }[] }[];
		expect(odds.formula).toBe('@hp - #REF!');
		expect(fear.rules!.map((r) => r.id)).toEqual(['a']);
		expect(hall.holds).toMatchObject([
			{ name: 'Butler', at: [3, 1], fields: [{ label: 'Worth', kind: 'number', value: 14682 }] },
			{ name: 'Chest' }
		]);
		expect(() => Table.create(file, { id: 'bob', name: 'Bob' })).not.toThrow();
	});

	it('tells nobody whether the name they guessed is one of something hidden', () => {
		const g = game();
		const guess = (name: string) => ({
			id: name,
			when: { tick: `${g.id('Cellar')}!turn` },
			if: `"${name}" = ""`,
			then: ['@n = 0']
		});
		const n = { id: 'n', label: 'N', kind: 'number', value: 1 };
		const rules = ['Cultist', 'Dragon'].map(guess);
		g.add('bob', 'Rook', one({ fields: [{ ...n, rules }] as SystemThing['fields'] }));
		const { thing } = g.taken('bob', 'Lamp') as { thing: SystemThing };
		const [field] = thing.fields as { rules: { id: string }[] }[];
		expect(field.rules.map((r) => r.id)).toEqual(['Cultist', 'Dragon']);
	});

	it('may be one thing, which finds its clock again in another room', () => {
		const g = game();
		const file = g.taken('bob', 'Rook') as { thing: SystemThing; clocks: object[] };
		expect(file.thing).not.toHaveProperty('spot');
		expect(file.clocks).toEqual([{ id: `${g.id('Cellar')}!turn`, label: 'Turn', value: 4 }]);
		const there = Table.create(
			{ format: 1, dice: 'DiceBot', room: { kind: 'room', name: 'Other' } },
			{ id: 'gina', name: 'Gina' }
		);
		there.handle('gina', { t: 'addFile', to: there.about.root, file: file as never });
		const [root, rook] = there.tree.all();
		expect(root.fields).toMatchObject([{ label: 'Turn', kind: 'clock', value: 4 }]);
		expect(fieldOf(rook, 'Fear')!.rules![0].when).toEqual({
			tick: `${root.id}!${root.fields[0].id}`
		});
		expect(there.tree.children(rook.id).map((t) => t.name)).toEqual(['Diary']);
	});

	it('is refused of what they can’t look into, or see', () => {
		const g = game();
		expect(() => g.taken('bob', 'Chest')).toThrow("You can't look inside Chest.");
		expect(() => g.taken('bob', 'Cultist')).toThrow('That is gone.');
	});
});

describe('in the real room', () => {
	start();

	it('keeps nothing of a bad file, and takes back a good one of any size as one step', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const names = () => gina.view.things.map((t) => t.name);
		const was = names();
		const add = (file: unknown) =>
			gina.send({ t: 'addFile', to: gina.view.room, file: file as AnyFile });
		const it = { id: 'a', kind: 'item' as const, name: 'It' };
		expect(await add(one({ ...it, holds: [it] }))).toMatch(/shares its id/);
		const note = { kind: 'note', name: 'Ü', fields: { Text: 'x'.repeat(LIMITS.text) } };
		await add(one({ holds: Array.from({ length: 49 }, () => note) as SystemThing[] }));
		expect(names()).toHaveLength(was.length + 50);
		await gina.send({ t: 'undo' });
		expect(names()).toEqual(was);
		// What was stored agrees, once the room has forgotten the rest.
		await sleep(name);
		expect((await Page.open(name, 'gina')).view.things.map((t) => t.name)).toEqual(was);
	});
});
