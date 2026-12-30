import { describe, expect, it } from 'vitest';
import { fieldOf } from './fields';
import type { ClientMessage, ViewThing } from './protocol';
import { read } from './say';
import { readSystem, writeSystem } from './system';
import { SYSTEMS } from './systems';
import millCreek from './testing/mill-creek.json';
import { readEntry, Table } from './table';
import type { Step } from './tree';

/** Mill Creek with Gina as GM, Alice playing Alice and Bob playing Bob. */
function game(...dice: number[]) {
	const table = Table.create(millCreek, { id: 'gina', name: 'Gina' });
	table.roller = () => dice.shift()!;
	table.join('alice', 'Alice');
	table.join('bob', 'Bob');
	table.settle();
	const things = (as: string) => table.view(as).things;
	const find = (as: string, name: string, inside?: string): ViewThing | undefined => {
		const holder = inside && things('gina').find((t) => t.name === inside)!.id;
		return things(as).find((t) => t.name === name && (!holder || t.parent === holder));
	};
	const id = (name: string, inside?: string) => find('gina', name, inside)!.id;
	const field = (name: string, label: string) =>
		fieldOf(
			things('gina').find((t) => t.name === name)!,
			label
		)!.id;
	const heard: Record<string, string[]> = { gina: [], alice: [], bob: [], carol: [] };
	const steps: Record<string, Step[]> = {};
	/** Handles a message and records the line each person gets, a later joiner's included. */
	const send = (as: string, m: ClientMessage) => {
		let r;
		try {
			r = table.handle(as, m);
		} catch (e) {
			table.rollback();
			throw e;
		}
		const { step } = table.changes();
		if (step.done.length) (steps[as] ??= []).push(JSON.parse(JSON.stringify(step)));
		table.settle();
		const lines = (p: string) => {
			const words = r.log && readEntry(r.log, p);
			return words ? [read(words)] : [];
		};
		for (const p of Object.keys(heard)) heard[p].push(...lines(p));
		return { ...r, lines };
	};
	/** As the room does: this person's last step, taken back or done again. */
	const undo = (as: string, step: Step, again = false) => {
		try {
			return table.takeBack(as, step, again);
		} catch (e) {
			table.rollback();
			throw e;
		} finally {
			table.settle();
		}
	};
	send('gina', { t: 'owner', id: id('Alice'), owner: 'alice' });
	send('gina', { t: 'owner', id: id('Bob'), owner: 'bob' });
	for (const p of Object.keys(heard)) heard[p].length = 0;
	return { table, find, id, field, send, heard, steps, undo };
}

describe('Table', () => {
	it('plays a shot by hand: Shoot, Damage, then the GM types the loss', () => {
		const { id, field, send, find, heard } = game(30, 7);
		send('alice', { t: 'press', id: id('Shoot', 'Alice') });
		send('alice', { t: 'press', id: id('Damage', 'Revolver') });
		send('gina', { t: 'field', id: id('Cultist'), field: field('Cultist', 'HP'), text: '-7' });
		expect(heard.gina).toEqual([
			'Shoot: (1D100<=50) → 30 → Success',
			'Damage: (1D10) → 7',
			'Cultist: HP 9 → 2'
		]);
		// Bob can't see into the Backpack or the Cultist: he gets the dice, not the names.
		expect(heard.bob).toEqual(['Shoot: (1D100<=50) → 30 → Success', '(1D10) → 7']);
		expect(find('gina', 'Cultist')!.fields[0]).toMatchObject({
			label: 'HP',
			value: { cur: 2, max: 9 }
		});
		expect(find('bob', 'Cultist')).toMatchObject({ inside: false, fields: [] });
	});

	it('never sends Bob the Rope once Alice has put it in her Backpack', () => {
		const { table, id, send, find, heard } = game();
		const rope = id('Rope');
		expect(find('bob', 'Rope')).toBeDefined();
		send('alice', { t: 'move', id: rope, to: id('Backpack', 'Alice') });
		expect(find('alice', 'Rope')).toMatchObject({ take: true, edit: true, owner: 'alice' });
		send('alice', { t: 'rename', id: rope, name: 'Silk rope' });
		send('alice', { t: 'addField', id: rope, label: 'Length', text: '15' });
		const sent = JSON.stringify([table.view('bob'), heard.bob.slice(1)]);
		expect(sent).not.toMatch(new RegExp(`rope|Length|${rope}`, 'i'));
		expect(heard.bob).toEqual(['takes Rope']);
		expect(heard.alice[0]).toBe('moves Rope from The old mill to Backpack');
		expect(() => send('bob', { t: 'move', id: rope, to: id('Bob') })).toThrow('That is gone.');
		send('alice', { t: 'move', id: rope, to: id('Bob') });
		expect(heard.bob.at(-1)).toBe('puts Silk rope in Bob');
		expect(find('bob', 'Silk rope')).toMatchObject({ edit: true, owner: 'bob' });
	});

	it('names nothing hidden in anyone else’s log', () => {
		const { id, field, send, heard } = game(12, 3);
		const [page, cellar] = [id('Torn page'), id('The cellar')];
		send('gina', { t: 'rename', id: page, name: 'Bloody page' });
		send('gina', { t: 'field', id: page, field: field('Bloody page', 'Text'), text: 'Run.' });
		send('gina', { t: 'move', id: id('Cultist'), to: cellar });
		send('gina', { t: 'press', id: id('Shoot', 'Cultist') });
		expect(heard.gina.at(-1)).toMatch(/^Cultist · Shoot: /);
		send('gina', { t: 'add', parent: cellar, kind: 'item' });
		send('gina', { t: 'move', id: id('Cultist'), to: id('The old mill') });
		expect(heard.bob).toEqual(['takes Cultist', 'puts Cultist in The old mill']);
		expect(heard.carol).toEqual(heard.bob);
		expect(heard.gina).toHaveLength(6);
		send('gina', { t: 'seen', id: page, who: ['alice'] });
		expect(heard.alice.at(-1)).toBe('shows Bloody page');
		expect(heard.bob).toHaveLength(2);
	});

	it('keeps a player with their character when the GM walks it into a hidden scene', () => {
		const { table, id, send, find, heard } = game();
		send('gina', { t: 'move', id: id('Alice'), to: id('The cellar') });
		const alice = find('alice', 'Alice')!;
		expect(alice.parent).toBe(table.view('alice').room);
		expect(alice).not.toHaveProperty('x');
		expect(find('bob', 'Alice')).toBeUndefined();
		expect(JSON.stringify([table.view('alice'), heard.alice])).not.toContain('cellar');
	});

	it('tells of a pasted copy only those who see it', () => {
		const { id, send, table } = game();
		send('gina', { t: 'seen', id: id('Alice'), who: ['alice'] });
		const { reply, lines } = send('gina', {
			...{ t: 'copy', id: id('Backpack', 'Bob') },
			to: id('Alice')
		} as ClientMessage);
		expect(reply).toMatchObject({ t: 'made', pasted: true });
		const made = (reply as { id: string }).id;
		const sees = (as: string) => table.view(as).things.some((t) => t.id === made);
		expect([sees('alice'), sees('bob')]).toEqual([true, false]);
		expect([lines('alice'), lines('bob')]).toEqual([['copies Backpack'], []]);
	});

	it('lets a player order their own backpack, and tells nothing of what is hidden there', () => {
		const { id, send, undo, steps, table } = game();
		const pack = id('Backpack', 'Bob');
		const made = (name: string) =>
			(send('gina', { t: 'add', parent: pack, kind: 'item', name }).reply as { id: string }).id;
		const [a, curse, b, c] = ['A', 'Curse', 'B', 'C'].map(made);
		send('gina', { t: 'seen', id: curse, who: [] });
		const order = (as: string) =>
			table
				.view(as)
				.things.filter((t) => [a, curse, b, c].includes(t.id))
				.map((t) => t.name)
				.join();
		const { log } = send('bob', { t: 'move', id: c, to: pack, before: a });
		expect(log).toBeUndefined();
		expect([order('bob'), order('gina')]).toEqual(['C,A,B', 'C,A,Curse,B']);
		undo('bob', steps.bob.at(-1)!);
		expect(order('bob')).toBe('A,B,C');
		// Naming what is hidden is as naming nothing.
		send('bob', { t: 'move', id: a, to: pack, before: curse });
		expect(order('bob')).toBe('B,C,A');
		expect(() => send('alice', { t: 'move', id: a, to: pack, before: b })).toThrow();
	});

	it('refuses what is not yours, and a guessed id says no more than "gone"', () => {
		const { id, field, send } = game();
		const refused: [string, ClientMessage, string][] = [
			[
				'bob',
				{ t: 'field', id: id('Alice'), field: field('Alice', 'HP'), text: '0' },
				"Alice isn't yours"
			],
			['bob', { t: 'addField', id: id('Alice'), label: 'x', text: '0' }, "Alice isn't yours"],
			['alice', { t: 'field', id: id('Alice'), field: field('Bob', 'HP'), text: '0' }, 'gone'],
			['alice', { t: 'addField', id: id('Alice'), label: 'hp', text: '0' }, 'has a hp already'],
			['alice', { t: 'toString' } as never, 'out of date'],
			['bob', { t: 'press', id: id('Shoot', 'Alice') }, "Shoot isn't yours to use."],
			['bob', { t: 'move', id: id('Alice'), to: id('Bob') }, "Alice isn't yours to move."],
			['bob', { t: 'rename', id: id('Torn page'), name: 'x' }, 'That is gone.'],
			['bob', { t: 'add', parent: id('The old mill'), kind: 'item' }, "isn't yours to change"],
			['bob', { t: 'copy', id: id('Bob') }, "The old mill isn't yours"],
			['bob', { t: 'copy', id: id('Backpack', 'Bob'), to: id('Alice') }, "Alice isn't yours"],
			['bob', { t: 'copy', id: id('Alice'), to: id('Bob') }, "Alice isn't yours"],
			['bob', { t: 'copy', id: id('Backpack', 'Bob'), to: id('Torn page') }, 'gone'],
			['bob', { t: 'show', id: id('How we play') }, 'Only the GM'],
			['bob', { t: 'save' }, 'Only the GM'],
			['bob', { t: 'dice', rules: 'DiceBot' }, 'Only the GM'],
			['bob', { t: 'discord', link: 'https://x' }, 'Only the GM'],
			['bob', { t: 'owner', id: id('Backpack', 'Bob'), owner: 'GM' }, 'Only the GM'],
			['gina', { t: 'owner', id: id('Bob'), owner: 'mallory' }, 'not here'],
			['gina', { t: 'seen', id: id('Bob'), who: ['mallory'] }, 'not here'],
			['gina', { t: 'add', parent: id('Bob'), kind: 'room' }, 'no such kind'],
			['gina', { t: 'move', id: id('Bob'), to: id('Backpack', 'Bob') }, 'inside itself'],
			['gina', { t: 'show', id: id('Torn page') }, 'Nobody else sees']
		];
		for (const [as, m, why] of refused) expect(() => send(as, m), m.t).toThrow(why);
	});

	it('is called what its maker’s language calls a new one, until it has a name', () => {
		const { id, send, find } = game();
		const parent = id('The old mill');
		send('gina', { t: 'add', parent, kind: 'item', called: '新物品' });
		expect(find('gina', '新物品')).toMatchObject({ kind: 'item' });
		expect(() => send('gina', { t: 'add', parent, kind: 'item', called: ' ' })).toThrow(
			'A thing needs a name.'
		);
	});

	it('gives nobody a closed chest’s insides by letting them carry it off', () => {
		const { table, id, send, find } = game();
		const mill = id('The old mill');
		const add = (parent: string, kind: 'item' | 'backpack', name: string) => {
			const { reply } = send('gina', { t: 'add', parent, kind });
			const made = (reply as { id: string }).id;
			send('gina', { t: 'rename', id: made, name });
			return made;
		};
		const chest = add(mill, 'backpack', 'Chest');
		add(chest, 'item', 'Idol');
		const steal = (what: string) => send('bob', { t: 'move', id: what, to: id('Bob') });
		expect(find('bob', 'Chest')).toMatchObject({ take: false });
		expect(() => steal(chest)).toThrow("Chest isn't yours to move.");
		const crate = add(mill, 'item', 'Crate');
		send('gina', { t: 'move', id: chest, to: crate });
		expect(() => steal(crate)).toThrow('Chest is closed, so only the GM can hand it over.');
		expect(JSON.stringify(table.view('bob'))).not.toContain('Idol');
		send('gina', { t: 'open', id: chest, who: 'all' });
		steal(crate);
		expect(find('bob', 'Idol')).toMatchObject({ owner: 'bob' });
	});

	it('lets Alice walk on while she carries a closed bag of Bob’s', () => {
		const { id, send, find } = game();
		const bag = id('Backpack', 'Bob');
		send('gina', { t: 'owner', id: bag, owner: 'bob' });
		// Handing a bag to Alice makes it hers, so the GM says once more that it is Bob's.
		send('gina', { t: 'move', id: bag, to: id('Alice') });
		send('gina', { t: 'owner', id: bag, owner: 'bob' });
		send('alice', { t: 'move', id: id('Alice'), to: id('Mill Creek') });
		expect(find('alice', 'Alice')!.parent).toBe(id('Mill Creek'));
		expect(find('alice', 'Crowbar')).toBeUndefined();
	});

	it('takes a token off the map and back, for whoever may take it', () => {
		const { table, id, send, find, heard } = game();
		const [mill, rope] = [id('The old mill'), id('Rope')];
		send('bob', { t: 'offMap', id: rope, to: mill });
		expect(find('alice', 'Rope')).toMatchObject({ parent: mill, take: true });
		expect(find('alice', 'Rope')!.x).toBeUndefined();
		expect(heard.alice).toEqual(['takes Rope off the map']);
		send('bob', { t: 'offMap', id: rope, to: mill });
		expect(heard.alice).toHaveLength(1);
		send('gina', { t: 'lead', id: mill, who: 'all' });
		const saved = readSystem(JSON.parse(JSON.stringify(writeSystem(table.tree, 'DiceBot'))));
		const kept = (name: string) => saved.tree.all().find((t) => t.name === name)!;
		expect([kept('Rope').x, kept('The old mill').lead]).toEqual([undefined, 'all']);
		send('alice', { t: 'move', id: rope, to: mill, x: 4, y: 1 });
		expect(find('bob', 'Rope')).toMatchObject({ x: 4, y: 1 });
		expect(() => send('bob', { t: 'offMap', id: id('Alice'), to: mill })).toThrow(
			"Alice isn't yours to move."
		);
		expect(() => send('gina', { t: 'offMap', id: rope, to: id('Bob') })).toThrow('no scene');
		const lines = heard.bob.length;
		send('gina', { t: 'offMap', id: id('Torn page'), to: mill });
		expect(heard.bob).toHaveLength(lines);
	});

	it('sends the size of what stands on a map, even of what is closed', () => {
		const { id, send, find } = game();
		send('gina', { t: 'addField', id: id('Cultist'), label: 'Size', text: '3' });
		expect(find('bob', 'Cultist')).toMatchObject({ inside: false, fields: [], size: 3 });
		send('gina', { t: 'offMap', id: id('Cultist'), to: id('The old mill') });
		expect(find('bob', 'Cultist')).not.toHaveProperty('size');
		expect(find('bob', 'Alice')).not.toHaveProperty('size');
	});

	it('moves the group for those who may go along, and tells the others nothing', () => {
		const { table, id, send, find, heard, steps, undo } = game();
		const [mill, cellar] = [id('The old mill'), id('The cellar')];
		send('gina', { t: 'go', id: mill });
		send('gina', { t: 'seen', id: cellar, who: 'all' });
		send('gina', { t: 'open', id: cellar, who: ['alice'] });
		for (const p of Object.keys(heard)) heard[p].length = 0;
		const before = JSON.stringify(table.view('bob'));
		const went = send('gina', { t: 'go', id: cellar });
		expect(went).toMatchObject({ show: cellar, within: true });
		expect(['alice', 'bob'].map((p) => table.sees(p, cellar, went.within))).toEqual([true, false]);
		expect(heard).toMatchObject({ alice: ['leads the group to The cellar'], bob: [], carol: [] });
		expect(JSON.stringify(table.view('bob'))).toBe(before);
		expect(find('bob', 'The old mill')).toMatchObject({ group: true });
		expect(find('alice', 'The cellar')).toMatchObject({ group: true });
		expect(find('alice', 'The old mill')).not.toHaveProperty('group');
		expect(JSON.stringify(table.view('gina'))).not.toContain('visited');
		undo('gina', steps.gina.at(-1)!);
		expect(find('alice', 'The old mill')).toMatchObject({ group: true });
	});

	it('lets only those the GM names move the group, there and further in', () => {
		const { id, send, find, steps, undo } = game();
		const [mill, cellar] = [id('The old mill'), id('The cellar')];
		send('gina', { t: 'seen', id: cellar, who: 'all' });
		send('gina', { t: 'move', id: cellar, to: mill });
		expect(() => send('alice', { t: 'go', id: cellar })).toThrow("isn't yours to move");
		expect(() => send('alice', { t: 'lead', id: mill, who: 'all' })).toThrow('Only the GM');
		send('gina', { t: 'lead', id: mill, who: ['alice'] });
		expect(find('alice', 'The cellar')).toMatchObject({ go: true });
		expect(find('alice', 'The old mill')).not.toHaveProperty('lead');
		expect(find('bob', 'The cellar')).not.toHaveProperty('go');
		send('alice', { t: 'go', id: cellar });
		expect(find('bob', 'The cellar')).toMatchObject({ group: true });
		expect(undo('alice', steps.alice.at(-1)!)).toBe(true);
		expect(find('bob', 'The cellar')).not.toHaveProperty('group');
		send('gina', { t: 'open', id: cellar, who: [] });
		expect(() => send('alice', { t: 'go', id: cellar })).toThrow("isn't yours to move");
		expect(() => send('gina', { t: 'go', id: id('Bob') })).toThrow('no scene');
	});

	it('shows a picture only from a safe link', () => {
		const { id, field, send, find } = game();
		send('alice', { t: 'addField', id: id('Alice'), label: 'Picture', text: 'x' });
		const picture = (text: string) => {
			send('alice', { t: 'field', id: id('Alice'), field: field('Alice', 'Picture'), text });
			return find('bob', 'Alice')!.picture;
		};
		expect(picture('https://example.com/a.png')).toBe('https://example.com/a.png');
		expect(picture('/maps/mill.svg')).toBe('/maps/mill.svg');
		for (const bad of ['http://192.168.0.1/x', '//example.com/a.png', 'data:image/png,x'])
			expect(picture(bad)).toBeUndefined();
	});

	it('reads what is typed into a field', () => {
		const { id, field, send, find } = game();
		const alice = id('Alice');
		const add = (label: string, text: string) =>
			send('alice', { t: 'addField', id: alice, label, text });
		const type = (label: string, text: string) =>
			send('alice', { t: 'field', id: alice, field: field('Alice', label), text });
		const value = (label: string) => fieldOf(find('alice', 'Alice')!, label)?.value;
		type('hp', '−4');
		expect(value('HP')).toEqual({ cur: 11, max: 15 });
		type('HP', '+ 2');
		type('HP', '20/30');
		expect(value('HP')).toEqual({ cur: 20, max: 30 });
		expect(() => type('HP', 'lots')).toThrow('HP is a number');
		expect(() => type('HP', '9'.repeat(400))).toThrow('too big');
		add('Luck', '55');
		add('Trade', 'Librarian');
		type('Trade', '7');
		expect([value('Luck'), value('Trade')]).toEqual([55, '7']);
		type('Luck', '5/9');
		expect(value('Luck')).toEqual({ cur: 5, max: 9 });
		send('alice', { t: 'removeField', id: alice, field: field('Alice', 'Luck') });
		expect(value('Luck')).toBeUndefined();
		expect(() => add('a{b}', '1')).toThrow("can't hold a {");
	});

	it('finds a Move’s field on its holders, then on the presser’s own character', () => {
		const { id, send, heard } = game(33, 44, 55);
		const spot = id('Spot check');
		send('alice', { t: 'press', id: spot });
		send('bob', { t: 'press', id: spot });
		expect(heard.carol).toEqual([
			'Spot check: (1D100<=40) → 33 → Success',
			'Spot check: (1D100<=60) → 44 → Success'
		]);
		expect(() => send('gina', { t: 'press', id: spot })).toThrow('No field Spot.');
		send('gina', { t: 'say', text: '.ra Firearms', from: id('Cultist') });
		expect(heard.gina.at(-1)).toBe('(1D100<=35) → 55 → Failure');
	});

	it('keeps a secret roll between the roller and the GM', () => {
		const { send, heard } = game(40);
		send('alice', { t: 'say', text: '.rah Spot' });
		expect(heard.alice).toEqual(['(1D100<=40) → 40 → Success (secret)']);
		expect(heard.gina).toEqual(heard.alice);
		expect(heard.bob).toEqual(['rolls in secret']);
	});

	it('makes one Bob can press out of Shoot dragged onto him', () => {
		const { id, send, find } = game(20);
		send('alice', { t: 'move', id: id('Shoot', 'Alice'), to: id('Bob') });
		expect(find('alice', 'Shoot', 'Bob')).toMatchObject({ use: false });
		const pressed = send('bob', { t: 'press', id: id('Shoot', 'Bob') });
		expect(pressed.lines('bob')).toEqual(['Shoot: (1D100<=25) → 20 → Success']);
	});

	it('comes back from its stored rows as it was', () => {
		const { table, id, send } = game();
		send('alice', { t: 'move', id: id('Rope'), to: id('Backpack', 'Alice') });
		const back = new Table(table.about, JSON.parse(JSON.stringify(table.tree.all())).reverse());
		for (const p of ['gina', 'alice', 'bob']) expect(back.view(p)).toEqual(table.view(p));
	});

	it('hands back only the things a change touched', () => {
		const { table, id, field } = game();
		const alice = id('Alice');
		table.handle('alice', { t: 'field', id: alice, field: field('Alice', 'HP'), text: '-7' });
		expect(table.changes().things.map(([x]) => x)).toEqual([alice]);
		expect(table.changes().about).toBeUndefined();
		expect(table.changes().step.done).toEqual([
			{ k: 'set', p: ['things', alice, 'fields', field('Alice', 'HP'), 'value', 'cur'], v: 8 }
		]);
	});

	it('tells a player nothing of how a field works, only what it shows', () => {
		const { table, id, field, send, find } = game();
		const [bob, hp] = [id('Bob'), field('Bob', 'HP')];
		const t = table.tree.edit(table.tree.get(bob));
		t.fields.find((f) => f.id === hp)!.rules = [
			{ id: 'r', when: { press: 'x' }, then: ['HP -= [The vampire]!Bite'] }
		];
		table.settle();
		expect(JSON.stringify(find('gina', 'Bob'))).toContain('vampire');
		// To Bob, who may change it, a rule reads as a formula would: what he may not know is #REF!.
		expect(JSON.stringify(find('bob', 'Bob'))).toContain('HP -= #REF!');
		expect(JSON.stringify(find('alice', 'Bob'))).not.toMatch(/vampire|rules|HP -=/);
		send('gina', { t: 'rename', id: bob, name: 'Rob' });
	});
});

describe('taking back', () => {
	it('undoes and redoes a person’s own step, and nobody else’s since', () => {
		const { id, field, send, find, steps, undo } = game();
		const [alice, hp] = [id('Alice'), field('Alice', 'HP')];
		const now = () => fieldOf(find('gina', 'Alice')!, 'HP')!.value;
		send('alice', { t: 'field', id: alice, field: hp, text: '-7' });
		expect(undo('alice', steps.alice[0])).toBe(true);
		expect(now()).toEqual({ cur: 15, max: 15 });
		expect(undo('alice', steps.alice[0], true)).toBe(true);
		expect(now()).toEqual({ cur: 8, max: 15 });
		send('gina', { t: 'field', id: alice, field: hp, text: '3' });
		expect(undo('alice', steps.alice[0])).toBe(false);
		expect(now()).toEqual({ cur: 3, max: 15 });
	});

	it('brings back a removed character with all it held, where it stood', () => {
		const { table, id, send, steps, undo } = game();
		const before = table.view('gina').things;
		send('gina', { t: 'remove', id: id('Alice') });
		expect(table.view('gina').things.length).toBeLessThan(before.length - 3);
		expect(undo('gina', steps.gina.at(-1)!)).toBe(true);
		expect(table.view('gina').things).toEqual(before);
	});

	it('leaves the table whole when what it needs is gone', () => {
		const { table, id, send, steps, undo } = game();
		const mill = id('The old mill');
		send('gina', { t: 'add', parent: mill, kind: 'backpack' });
		const [, , made] = steps.gina;
		const sack = id('New backpack');
		send('alice', { t: 'move', id: id('Rope'), to: sack });
		const before = table.view('gina');
		// Taking back the sack would leave the rope in nothing.
		expect(() => undo('gina', made)).toThrow("can't be taken back");
		expect(table.view('gina')).toEqual(before);
		send('gina', { t: 'move', id: id('Rope'), to: mill });
		send('gina', { t: 'remove', id: sack });
		expect(undo('alice', steps.alice[0])).toBe(false);
	});

	it('never undoes past what a person may still change', () => {
		const { id, field, send, steps, undo } = game();
		const [bob, hp] = [id('Bob'), field('Bob', 'HP')];
		send('bob', { t: 'field', id: bob, field: hp, text: '-1' });
		send('gina', { t: 'owner', id: bob, owner: 'alice' });
		expect(() => undo('bob', steps.bob[0])).toThrow("Bob isn't yours to change any more.");
		send('gina', { t: 'seen', id: bob, who: [] });
		send('gina', { t: 'rename', id: bob, name: 'The traitor' });
		// A thing hidden since tells nothing, its new name least of all.
		expect(() => undo('bob', steps.bob[0])).toThrow('That is gone.');
		send('gina', { t: 'dice', rules: 'DiceBot' });
		expect(() => undo('bob', steps.gina.at(-1)!)).toThrow('Only the GM');
		expect(undo('gina', steps.gina.at(-1)!)).toBe(true);
	});
});

describe('a system', () => {
	it('is the table as it stands, without its people', () => {
		const { table, id, field, send } = game();
		send('gina', { t: 'field', id: id('Cultist'), field: field('Cultist', 'HP'), text: '-7' });
		send('gina', { t: 'seen', id: id('Torn page'), who: ['alice'] });
		send('alice', { t: 'move', id: id('Rope'), to: id('Backpack', 'Alice') });
		const { save } = send('gina', { t: 'save' });
		expect(JSON.stringify(save)).not.toMatch(/gina|"alice"|"bob"/);

		const opened = Table.create(JSON.parse(JSON.stringify(save)), { id: 'dave', name: 'Dave' });
		const plain = (t: Table, as: string) => {
			const { things } = t.view(as);
			const names = new Map(things.map((x) => [x.id, x.name]));
			return things.map((x) => [names.get(x.parent!), x.kind, x.name, x.x, x.y, x.fields]);
		};
		expect(plain(opened, 'dave').sort()).toEqual(plain(table, 'gina').sort());
		opened.join('alice', 'Alice');
		expect(opened.view('alice').things.map((t) => t.name)).not.toContain('Torn page');
	});

	it.each(Object.entries(SYSTEMS))('%s opens, and what it writes opens the same', (_, file) => {
		// Each thing has a new id each time, which its rules name too.
		const plain = (t: ReturnType<typeof readSystem>) =>
			t.tree
				.all()
				.reduce(
					(json, x, i) => json.replaceAll(x.id, `thing${i}`),
					JSON.stringify(writeSystem(t.tree, t.dice))
				)
				.replace(/"id":"[\w-]{36}",?/g, '');
		const first = readSystem(file);
		const again = readSystem(JSON.parse(JSON.stringify(writeSystem(first.tree, first.dice))));
		expect(plain(again)).toEqual(plain(first));
		expect(first.tree.get(first.tree.rootId).name).toBe(file.room.name);
	});

	it('gives every thing a new id, and its formulas and rules follow', () => {
		const file = {
			format: 2,
			dice: 'DiceBot',
			room: {
				kind: 'room',
				name: 'R',
				holds: [
					{ id: 'gm', kind: 'move', name: 'Curse' },
					{
						id: 'mira',
						kind: 'character',
						name: 'Mira',
						fields: [
							{ id: 'might', label: 'Might', kind: 'number', value: 2 },
							{ label: 'Defense', kind: 'formula', formula: '10 + @{mira!might}' },
							{
								label: 'HP',
								kind: 'resource',
								value: { cur: 7, max: 12 },
								rules: [{ id: 'r', when: { press: 'gm!' }, then: ['HP -= 1d6'] }]
							},
							{ label: 'Turn', kind: 'clock' }
						]
					}
				]
			}
		};
		const { tree } = readSystem(file);
		const [move, mira] = tree.children(tree.rootId);
		expect(mira.id).not.toBe('mira');
		expect(mira.fields[1].formula).toBe(`10 + @{${mira.id}!might}`);
		expect(mira.fields[2].rules![0].when).toEqual({ press: `${move.id}!` });
		expect(mira.fields[3].value).toBe(1);
	});

	it('says what is wrong with a file it refuses', () => {
		const open = (room: unknown, more = {}) =>
			readSystem({ format: 1, dice: 'DiceBot', room, ...more });
		const room = (...holds: unknown[]) => ({ kind: 'room', name: 'R', holds });
		expect(() => readSystem(null)).toThrow("the file isn't a thing");
		expect(() => open(room(), { format: 9 })).toThrow("isn't a HarnessTRPG table");
		expect(() => open(room(), { dice: 'toString' })).toThrow('names no rules: toString');
		expect(() => open(room({ kind: 'dragon', name: 'x' }))).toThrow(
			'the room › R has the wrong kind'
		);
		expect(() => open(room(room()))).toThrow('wrong kind: room');
		expect(() => open(room({ kind: 'item', name: ' ' }))).toThrow('needs a name');
		expect(() => open(room({ kind: 'item', name: 'x', fields: { HP: ['a', 2] } }))).toThrow(
			"HP isn't a number or text"
		);
		const field = (f: object) => () => open(room({ kind: 'item', name: 'x', fields: [f] }));
		expect(field({ label: 'A', kind: 'map' })).toThrow('no such kind');
		expect(field({ label: 'A', kind: 'number', value: 'x' })).toThrow('A holds no number');
		expect(field({ label: 'A', kind: 'text', formula: 3 })).toThrow('a formula that is not text');
		expect(field({ label: 'A', kind: 'table', columns: [{}] })).toThrow('malformed columns');
		const two = { kind: 'item', name: 'x', fields: { hp: 1, HP: 2 } };
		expect(() => open(room(two))).toThrow('two fields named HP');
		const many = Array.from({ length: 1001 }, () => ({ kind: 'item', name: 'x' }));
		expect(() => open(room(...many))).toThrow('past 1000 things');
	});
});
