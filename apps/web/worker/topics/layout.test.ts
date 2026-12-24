import { describe, expect, it } from 'vitest';
import { fieldOf, type FieldData } from '../fields';
import { LIMITS } from '../limits';
import type { ClientMessage, ViewThing } from '../protocol';
import { read } from '../say';
import { SYSTEMS } from '../systems';
import { readEntry, Table } from '../table';
import { Page, room, start } from '../testing/pages';
import type { Step } from '../tree';

/** Mill Creek with Gina as GM, Alice playing Alice and Bob playing Bob. */
function game(file: unknown = SYSTEMS['mill-creek']) {
	const table = Table.create(file, { id: 'gina', name: 'Gina' });
	table.join('alice', 'Alice');
	table.join('bob', 'Bob');
	table.settle();
	const steps: Step[] = [];
	const send = (as: string, m: ClientMessage) => {
		try {
			const r = table.handle(as, m);
			const { step } = table.changes();
			if (step.done.length) steps.push(JSON.parse(JSON.stringify(step)));
			return r;
		} catch (e) {
			table.rollback();
			throw e;
		} finally {
			table.settle();
		}
	};
	const see = (as: string, name: string): ViewThing =>
		table.view(as).things.find((t) => t.name === name)!;
	const id = (name: string) => see('gina', name).id;
	const f = (name: string, label: string) => fieldOf(see('gina', name), label)!;
	const make = (parent: string, kind: 'note' | 'item' | 'character', name: string) => {
		const { reply } = send('gina', { t: 'add', parent: id(parent), kind });
		send('gina', { t: 'rename', id: (reply as { id: string }).id, name });
		return (reply as { id: string }).id;
	};
	if (file === SYSTEMS['mill-creek'])
		for (const n of ['Alice', 'Bob'])
			send('gina', { t: 'owner', id: id(n), owner: n.toLowerCase() });
	steps.length = 0;
	return { table, send, steps, see, id, f, make };
}

const text = (label: string, more: Partial<FieldData> = {}): FieldData => ({
	id: `new-${label}`,
	label,
	kind: 'text',
	value: '',
	tab: 'main',
	box: { x: 0, y: 400, w: 160, h: 88 },
	...more
});

describe('arranging', () => {
	it('lays out the whole sheet with its first change, and one undo gives the column back', () => {
		const { table, send, steps, see, id, f } = game();
		const before = see('alice', 'Alice');
		const ids = ['HP', 'Firearms', 'Spot'].map((l) => f('Alice', l).id);
		send('alice', { t: 'place', id: id('Alice'), at: ids.map((x) => ({ id: x, box: { y: 80 } })) });
		const alice = see('bob', 'Alice');
		expect(alice.tabs).toEqual([{ id: 'main', name: 'Main' }]);
		expect(alice.fields.map((x) => [x.label, x.box])).toEqual([
			['HP', { x: 0, y: 80, w: 240, h: 88 }],
			['Firearms', { x: 256, y: 80, w: 160, h: 88 }],
			['Spot', { x: 0, y: 80, w: 160, h: 88 }]
		]);
		expect(steps).toHaveLength(1);
		table.takeBack('alice', steps[0], false);
		expect(see('alice', 'Alice')).toEqual(before);
	});

	it('changes only what a message names, so two people’s hands add up', () => {
		const { send, see, id, f } = game();
		const [alice, hp] = [id('Alice'), f('Alice', 'HP').id];
		const place = (as: string, put: object) =>
			send(as, { t: 'place', id: alice, at: [{ id: hp, ...put }] });
		place('alice', { box: { x: 13 } });
		place('gina', { box: { w: 301, z: 4 }, bind: 'b', hideLabel: true });
		place('alice', { box: { y: -30 } });
		expect(fieldOf(see('bob', 'Alice'), 'HP')).toMatchObject({
			box: { x: 16, y: -32, w: 304, h: 88, z: 4 },
			bind: 'b',
			hideLabel: true
		});
		place('gina', { bind: null, hideLabel: false });
		const f2 = fieldOf(see('bob', 'Alice'), 'HP')!;
		expect('bind' in f2 || 'hideLabel' in f2).toBe(false);
	});

	it('lets a drag land without what someone removed meanwhile', () => {
		const { send, see, id, f } = game();
		const [alice, hp, spot] = [id('Alice'), f('Alice', 'HP').id, f('Alice', 'Spot').id];
		send('gina', { t: 'removeField', id: alice, field: spot });
		const at = [spot, hp].map((x) => ({ id: x, box: { x: 48 } }));
		send('alice', { t: 'place', id: alice, at });
		expect(fieldOf(see('alice', 'Alice'), 'HP')!.box!.x).toBe(48);
		expect(() => send('alice', { t: 'place', id: alice, at: at.slice(0, 1) })).toThrow('gone');
	});

	it('refuses everyone but the owner and the GM, and what makes no sense from them', () => {
		const { send, see, id, f, make } = game();
		const [alice, hp, bob] = [id('Alice'), f('Alice', 'HP').id, id('Bob')];
		const all: ClientMessage[] = [
			{ t: 'place', id: alice, at: [{ id: hp, box: { x: 8 } }] },
			{ t: 'addFields', id: alice, fields: [text('Luck')] },
			{ t: 'clear', id: alice, ids: [hp] },
			{ t: 'addTab', id: alice, tab: 'two', name: 'Two' },
			{ t: 'renameTab', id: alice, tab: 'main', name: 'Two' },
			{ t: 'moveTab', id: alice, tab: 'main', to: 0 },
			{ t: 'removeTab', id: alice, tab: 'main' }
		];
		for (const m of all) expect(() => send('bob', m), m.t).toThrow("Alice isn't yours to change.");
		for (const m of [
			{ t: 'keepTemplate', id: bob, name: 'x' },
			{ t: 'dropTemplate', template: 'x' },
			{ t: 'addFrom', parent: bob, template: 'x' }
		] as ClientMessage[])
			expect(() => send('bob', m), m.t).toThrow('Only the GM');
		expect(see('bob', 'Alice').tabs).toBeUndefined();

		const page = make('Alice', 'note', 'Secret');
		send('gina', { t: 'seen', id: page, who: [] });
		const box = { x: 0, y: 0, w: 160, h: 88 };
		const bad: [object, string][] = [
			[{ t: 'place', at: [] }, "can't stand"],
			[{ t: 'place', at: [null] }, 'gone'],
			[{ t: 'place', at: [{ id: page, tab: 'main', box }] }, 'gone'],
			[{ t: 'place', at: [{ id: hp, box: { x: '8' } }] }, "can't stand"],
			[{ t: 'place', at: [{ id: hp, box: { z: 0.5 } }] }, "can't stand"],
			[{ t: 'place', at: [{ id: hp, tab: 'nowhere' }] }, 'gone'],
			[{ t: 'place', at: [{ id: hp, bind: {} }] }, "can't stand"],
			[{ t: 'addFields', fields: [text('A', { box: undefined })] }, "can't stand"],
			[{ t: 'addFields', fields: [text('A', { tab: 'nowhere' })] }, "can't stand"],
			[{ t: 'addFields', fields: [text('A', { id: hp })] }, "can't stand"],
			[{ t: 'addFields', fields: [text('A', { value: 5 })] }, "can't stand"],
			[{ t: 'addFields', fields: [text('A', { rules: 5 as never })] }, 'malformed rules'],
			[{ t: 'addFields', fields: Array(LIMITS.fields + 1).fill(text('A')) }, 'at most 200'],
			[{ t: 'clear', ids: ['x'] }, 'gone'],
			[{ t: 'addTab', tab: 'main', name: 'x' }, "can't stand"],
			[{ t: 'addTab', tab: 'two', name: ' ' }, 'needs a name'],
			[{ t: 'moveTab', tab: 'main', to: 'x' }, "can't stand"],
			[{ t: 'removeTab', tab: 'main' }, 'keeps one tab']
		];
		for (const [m, why] of bad)
			expect(() => send('alice', { id: alice, ...m } as never), JSON.stringify(m)).toThrow(why);
		send('alice', { t: 'place', id: alice, at: [{ id: hp, box: { x: 1e300, w: 1e300 } }] });
		expect(fieldOf(see('bob', 'Alice'), 'HP')!.box).toMatchObject({ x: 0, w: 4000 });
	});

	it('stands a held thing on its holder’s sheet, for those who see it only', () => {
		const { table, send, see, id, make } = game();
		const alice = id('Alice');
		const page = make('Alice', 'note', 'Curse');
		send('gina', { t: 'seen', id: page, who: [] });
		const box = { x: 0, y: 640, w: 240, h: 160 };
		send('gina', { t: 'addTab', id: alice, tab: 'gear', name: 'Gear' });
		send('gina', { t: 'place', id: alice, at: [{ id: page, tab: 'gear', box }] });
		const shoot = see('alice', 'Shoot').id;
		send('alice', { t: 'place', id: alice, at: [{ id: shoot, tab: 'main', box }] });
		expect(see('gina', 'Curse').spot).toEqual({ tab: 'gear', box });
		expect(see('bob', 'Shoot').spot).toEqual({ tab: 'main', box });
		expect(JSON.stringify(table.view('alice'))).not.toMatch(new RegExp(`${page}|Curse`));
		// Nor does the tab it stands on tell of it: to Alice that tab is empty.
		send('alice', { t: 'removeTab', id: alice, tab: 'gear' });
		expect(see('gina', 'Curse')).toBeDefined();
		send('alice', { t: 'clear', id: alice, ids: [shoot] });
		expect(see('bob', 'Shoot').spot).toBeUndefined();
	});

	it('takes a thing off the sheet once it is held elsewhere, and leaves a copy off it', () => {
		const { send, see, id, table } = game();
		const [alice, shoot] = [id('Alice'), id('Shoot')];
		const box = { x: 0, y: 640, w: 240, h: 80 };
		const place = () =>
			send('alice', { t: 'place', id: alice, at: [{ id: shoot, tab: 'main', box }] });
		place();
		send('alice', { t: 'copy', id: shoot });
		const moves = table
			.view('alice')
			.things.filter((t) => t.parent === alice && t.name === 'Shoot');
		expect(moves.map((t) => !!t.spot)).toEqual([true, false]);
		send('gina', { t: 'copy', id: alice });
		const twin = table.view('gina').things.filter((t) => t.name === 'Alice')[1];
		expect(table.view('gina').things.filter((t) => t.parent === twin.id && t.spot)).toHaveLength(1);
		send('alice', { t: 'move', id: shoot, to: id('Bob') });
		expect(see('bob', 'Bob').tabs).toBeUndefined();
		expect(table.view('bob').things.find((t) => t.id === shoot)!.spot).toBeUndefined();
	});

	it('has tabs to name, order and empty', () => {
		const { send, see, id, f } = game();
		const alice = id('Alice');
		const tabs = () =>
			see('bob', 'Alice')
				.tabs!.map((t) => t.name)
				.join();
		send('alice', { t: 'addTab', id: alice, tab: 'b', name: 'Gear' });
		send('alice', { t: 'addTab', id: alice, tab: 'c', name: 'Story' });
		send('alice', { t: 'renameTab', id: alice, tab: 'main', name: ' Fight ' });
		send('alice', { t: 'moveTab', id: alice, tab: 'c', to: 0 });
		expect(tabs()).toBe('Story,Fight,Gear');
		send('alice', { t: 'place', id: alice, at: [{ id: f('Alice', 'HP').id, tab: 'b' }] });
		expect(() => send('alice', { t: 'removeTab', id: alice, tab: 'b' })).toThrow(
			'Empty Gear first'
		);
		send('alice', { t: 'removeTab', id: alice, tab: 'c' });
		expect(tabs()).toBe('Fight,Gear');
	});

	it('tells of new fields and removed ones only those who may change the thing', () => {
		const { send, see, id } = game();
		const alice = id('Alice');
		const added = send('alice', {
			t: 'addFields',
			id: alice,
			fields: [text('HP'), text('Hunger', { showIf: 'HP < 5' })]
		});
		expect(fieldOf(see('gina', 'Alice'), 'Hunger')).toMatchObject({ kind: 'text', tab: 'main' });
		expect(see('gina', 'Alice').fields.map((x) => x.label)).toContain('HP 2');
		const line = (r: typeof added, who: string) => read(readEntry(r.log!, who) ?? '');
		expect(line(added, 'gina')).toBe('HP 2, Hunger added');
		expect(line(added, 'bob')).toBe('');
		const named = send('gina', {
			t: 'renameField',
			id: alice,
			field: 'new-Hunger',
			text: 'Thirst'
		});
		expect(line(named, 'alice')).toBe('Alice: Hunger is now Thirst');
		expect(line(named, 'bob')).toBe('');
		const removed = send('gina', { t: 'clear', id: alice, ids: ['new-HP', 'new-Hunger'] });
		expect(line(removed, 'alice')).toBe('Alice: HP 2, Thirst removed');
		expect(line(removed, 'bob')).toBe('');
	});
});

describe('a template', () => {
	/** Alice with a sheet of two tabs, a note and a Move on it, and a formula that names herself. */
	function sheet() {
		const g = game();
		const { send, id, f, make } = g;
		const alice = id('Alice');
		const box = { x: 0, y: 640, w: 240, h: 160 };
		const fields = [
			text('Story', { value: 'Born in Arkham.' }),
			text('Shots', { kind: 'track', value: [true, false, false] }),
			text('Aim', { kind: 'formula', formula: `@{${alice}!${f('Alice', 'Spot').id}} * 2` })
		];
		send('alice', { t: 'addTab', id: alice, tab: 'gear', name: 'Gear' });
		send('alice', { t: 'addFields', id: alice, fields });
		const diary = make('Alice', 'note', 'Diary');
		const text_ = fieldOf(g.see('gina', 'Diary'), 'Text')!.id;
		send('gina', { t: 'field', id: diary, field: text_, text: 'My secret.' });
		send('alice', { t: 'place', id: alice, at: [{ id: diary, tab: 'gear', box }] });
		send('gina', { t: 'keepTemplate', id: alice, name: 'Investigator' });
		return { ...g, alice };
	}
	const shape = (t: ViewThing) => ({
		tabs: t.tabs,
		fields: t.fields.map((f) => [f.label, f.kind, f.tab, f.box])
	});

	it('starts a character with the shape and none of the values', () => {
		const { table, send, see, id, alice } = sheet();
		const [{ id: template }] = table.view('gina').templates!;
		expect(JSON.stringify(table.view('gina').templates)).not.toMatch(/Arkham|secret|"cur"/);
		const { reply } = send('gina', { t: 'addFrom', parent: id('The old mill'), template });
		const made = table.view('gina').things.find((t) => t.id === (reply as { id: string }).id)!;
		expect(made).toMatchObject({ name: 'New character', owner: undefined });
		expect(shape(made)).toEqual(shape(see('gina', 'Alice')));
		const value = (label: string) => fieldOf(made, label)!.value;
		expect([value('Story'), value('Firearms')]).toEqual(['', 0]);
		expect(value('Shots')).toEqual([false, false, false]);
		expect(fieldOf(made, 'Aim')!.formula).toBe(`@{${made.id}!${fieldOf(made, 'Spot')!.id}} * 2`);
		const held = table.view('gina').things.filter((t) => t.parent === made.id);
		expect(held.map((t) => t.name)).toEqual(['Shoot', 'Diary']);
		expect(fieldOf(held[0], 'Dice')!.value).toBe('CC<={Firearms}');
		expect(fieldOf(held[1], 'Text')!.value).toBe('');
		expect(held[1].spot).toEqual(see('gina', 'Diary').spot);
		send('gina', { t: 'remove', id: alice });
		send('gina', { t: 'addFrom', parent: id('The old mill'), template });
	});

	it('is the GM’s alone to know of', () => {
		const { table, send } = sheet();
		expect(JSON.stringify(table.view('alice'))).not.toContain('Investigator');
		const [{ id: template }] = table.view('gina').templates!;
		send('gina', { t: 'dropTemplate', template });
		expect(table.view('gina').templates).toBeUndefined();
	});

	it('goes along in a file, with the sheets as they stand', () => {
		const { send, see } = sheet();
		const { json } = send('gina', { t: 'export' }).reply as { json: string };
		const opened = game(JSON.parse(json));
		expect(shape(opened.see('gina', 'Alice'))).toEqual(shape(see('gina', 'Alice')));
		expect(opened.see('gina', 'Diary').spot).toEqual(see('gina', 'Diary').spot);
		const [{ id: template, thing }] = opened.table.view('gina').templates!;
		expect(thing.name).toBe('Investigator');
		opened.send('gina', { t: 'addFrom', parent: opened.id('The old mill'), template });
		expect(shape(opened.see('gina', 'New character'))).toEqual(shape(see('gina', 'Alice')));
		const again = opened.send('gina', { t: 'export' }).reply as { json: string };
		expect(JSON.parse(again.json).templates).toHaveLength(1);
	});

	it('says what is wrong with tabs, places and templates in a file it refuses', () => {
		const open =
			(more: object, top = {}) =>
			() =>
				game({
					format: 2,
					dice: 'DiceBot',
					room: { kind: 'room', name: 'R', holds: [{ kind: 'item', name: 'x', ...more }] },
					...top
				});
		expect(open({ tabs: 'main' })).toThrow('bad tabs');
		expect(
			open({
				tabs: [
					{ id: 'a', name: 'A' },
					{ id: 'a', name: 'B' }
				]
			})
		).toThrow('bad tabs');
		expect(open({ spot: { tab: 'a', box: { x: 'left' } } })).toThrow('has a place that is none');
		expect(open({ fields: [text('A', { box: {} as never })] })).toThrow('has a place that is none');
		expect(open({}, { templates: [{ kind: 'item', name: 'x' }] })).toThrow('wrong kind: item');
	});
});

start();

describe('an arranged sheet in a real room', () => {
	it('sends the others the same sheet, and nothing of what is hidden on it', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const bob = await Page.open(name, 'bob');
		await gina.until(() => gina.online.length === 2);
		const alice = gina.thing('Alice');
		const page = gina.thing('Torn page').id;
		await gina.send({ t: 'move', id: page, to: alice.id });
		const box = { x: 0, y: 400, w: 240, h: 160 };
		const heard = bob.got.length;
		await gina.send({ t: 'keepTemplate', id: alice.id, name: 'Investigator' });
		const hp = alice.fields[0].id;
		const at = [
			{ id: hp, box: { x: 96 } },
			{ id: page, tab: 'main', box }
		];
		expect(await gina.send({ t: 'place', id: alice.id, at })).toBeUndefined();
		await bob.until(() => !!bob.thing('Alice').tabs);
		await gina.send({ t: 'place', id: alice.id, at: [{ id: page, box: { x: 80 } }] });
		await gina.send({ t: 'undo' });
		await gina.send({ t: 'rename', id: alice.id, name: 'Alicia' });
		await bob.until(() => !!bob.thing('Alicia'));
		expect(bob.thing('Alicia').fields).toEqual(gina.thing('Alicia').fields);
		// The template, the page's own drag and its undo are three silences.
		expect(bob.got.slice(heard).map((m) => m.t)).toEqual(['change', 'change']);
		expect(JSON.stringify(bob.got)).not.toMatch(new RegExp(`${page}|Investigator`));
		const refusal = await bob.send({ t: 'place', id: alice.id, at: at.slice(0, 1) });
		expect(refusal).toBe("Alicia isn't yours to change.");
	});
});
