import { describe, expect, it } from 'vitest';
import type { ClientMessage, ViewThing } from './protocol';
import { readSystem, writeSystem } from './system';
import { SYSTEMS } from './systems';
import { readEntry, Table, type NewEntry } from './table';

/** Mill Creek with Gina as GM, Alice playing Alice and Bob playing Bob. */
function game(...dice: number[]) {
	const table = Table.create(SYSTEMS['mill-creek'], 'gina');
	table.roller = () => dice.shift()!;
	table.join('alice');
	table.join('bob');
	const things = (as: string) => table.view(as, []).things;
	const find = (as: string, name: string, inside?: string): ViewThing | undefined => {
		const holder = inside && things('gina').find((t) => t.name === inside)!.id;
		return things(as).find((t) => t.name === name && (!holder || t.parent === holder));
	};
	const id = (name: string, inside?: string) => find('gina', name, inside)!.id;
	const heard: Record<string, string[]> = { gina: [], alice: [], bob: [], carol: [] };
	/** Handles a message and records the line each person gets, a later joiner's included. */
	const send = (as: string, m: ClientMessage) => {
		const r = table.handle(as, m);
		const lines = (p: string) =>
			(r.log ?? []).map((e: NewEntry) => readEntry(e, p)).filter((l) => l !== undefined);
		for (const p of Object.keys(heard)) heard[p].push(...lines(p));
		return { ...r, lines };
	};
	send('gina', { t: 'owner', id: id('Alice'), owner: 'alice' });
	send('gina', { t: 'owner', id: id('Bob'), owner: 'bob' });
	for (const p of Object.keys(heard)) heard[p].length = 0;
	return { table, find, id, send, heard };
}

describe('Table', () => {
	it('plays a shot by hand: Shoot, Damage, then the GM types the loss', () => {
		const { id, send, find, heard } = game(30, 7);
		send('alice', { t: 'press', id: id('Shoot', 'Alice') });
		send('alice', { t: 'press', id: id('Damage', 'Revolver') });
		send('gina', { t: 'field', id: id('Cultist'), key: 'HP', value: '-7' });
		expect(heard.gina).toEqual([
			'Shoot: (1D100<=50) → 30 → Success',
			'Damage: (1D10) → 7',
			'Cultist: HP 9 → 2'
		]);
		// Bob can't see into the Backpack or the Cultist: he gets the dice, not the names.
		expect(heard.bob).toEqual(['Shoot: (1D100<=50) → 30 → Success', '(1D10) → 7']);
		expect(find('gina', 'Cultist')!.fields[0]).toEqual({ key: 'HP', value: 2, max: 9 });
		expect(find('bob', 'Cultist')).toMatchObject({ inside: false, fields: [] });
	});

	it('never sends Bob the Rope once Alice has put it in her Backpack', () => {
		const { table, id, send, find, heard } = game();
		const rope = id('Rope');
		expect(find('bob', 'Rope')).toBeDefined();
		send('alice', { t: 'move', id: rope, to: id('Backpack', 'Alice') });
		expect(find('alice', 'Rope')).toMatchObject({ take: true, edit: true, owner: 'alice' });
		send('alice', { t: 'rename', id: rope, name: 'Silk rope' });
		send('alice', { t: 'field', id: rope, key: 'Length', value: '15' });
		const sent = JSON.stringify([table.view('bob', []), heard.bob.slice(1)]);
		expect(sent).not.toMatch(new RegExp(`rope|Length|${rope}`, 'i'));
		expect(heard.bob).toEqual(['takes Rope']);
		expect(heard.alice[0]).toBe('moves Rope from The old mill to Backpack');
		expect(() => send('bob', { t: 'move', id: rope, to: id('Bob') })).toThrow('That is gone.');
		send('alice', { t: 'move', id: rope, to: id('Bob') });
		expect(heard.bob.at(-1)).toBe('puts Silk rope in Bob');
		expect(find('bob', 'Silk rope')).toMatchObject({ edit: true, owner: 'bob' });
	});

	it('names nothing hidden in anyone else’s log', () => {
		const { id, send, heard } = game(12, 3);
		const [page, cellar] = [id('Torn page'), id('The cellar')];
		send('gina', { t: 'rename', id: page, name: 'Bloody page' });
		send('gina', { t: 'field', id: page, key: 'Text', value: 'Run.' });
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
		expect(alice.parent).toBe(table.view('alice', []).room);
		expect(alice).not.toHaveProperty('x');
		expect(find('bob', 'Alice')).toBeUndefined();
		expect(JSON.stringify([table.view('alice', []), heard.alice])).not.toContain('cellar');
	});

	it('refuses what is not yours, and a guessed id says no more than "gone"', () => {
		const { id, send } = game();
		const refused: [string, ClientMessage, string][] = [
			['bob', { t: 'field', id: id('Alice'), key: 'HP', value: '0' }, "Alice isn't yours"],
			['bob', { t: 'press', id: id('Shoot', 'Alice') }, "Shoot isn't yours to use."],
			['bob', { t: 'move', id: id('Alice'), to: id('Bob') }, "Alice isn't yours to move."],
			['bob', { t: 'rename', id: id('Torn page'), name: 'x' }, 'That is gone.'],
			['bob', { t: 'add', parent: id('The old mill'), kind: 'item' }, "isn't yours to change"],
			['bob', { t: 'copy', id: id('Bob') }, "The old mill isn't yours"],
			['bob', { t: 'show', id: id('How we play') }, 'Only the GM'],
			['bob', { t: 'save' }, 'Only the GM'],
			['bob', { t: 'export' }, 'Only the GM'],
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
		expect(JSON.stringify(table.view('bob', []))).not.toContain('Idol');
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

	it('shows a picture only from a safe link', () => {
		const { id, send, find } = game();
		const picture = (value: string) => {
			send('alice', { t: 'field', id: id('Alice'), key: 'Picture', value });
			return find('bob', 'Alice')!.picture;
		};
		expect(picture('https://example.com/a.png')).toBe('https://example.com/a.png');
		expect(picture('/maps/mill.svg')).toBe('/maps/mill.svg');
		for (const bad of ['http://192.168.0.1/x', '//example.com/a.png', 'data:image/png,x'])
			expect(picture(bad)).toBeUndefined();
	});

	it('reads what is typed into a field', () => {
		const { id, send, find } = game();
		const alice = id('Alice');
		const type = (key: string, value: string | null) =>
			send('alice', { t: 'field', id: alice, key, value });
		const field = (key: string) => find('alice', 'Alice')!.fields.find((f) => f.key === key);
		type('hp', '−4');
		expect(field('HP')).toEqual({ key: 'HP', value: 11, max: 15 });
		type('HP', '+ 2');
		type('HP', '20/30');
		expect(field('HP')).toEqual({ key: 'HP', value: 20, max: 30 });
		expect(() => type('HP', 'lots')).toThrow('HP is a number');
		expect(() => type('HP', '9'.repeat(400))).toThrow('too big');
		type('Luck', '55');
		type('Trade', 'Librarian');
		type('Trade', '7');
		expect([field('Luck')?.value, field('Trade')?.value]).toEqual([55, '7']);
		type('Luck', null);
		expect(field('Luck')).toBeUndefined();
		expect(() => type('a{b}', '1')).toThrow("can't hold {");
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
		send('gina', { t: 'roll', text: '.ra Firearms', from: id('Cultist') });
		expect(heard.gina.at(-1)).toBe('(1D100<=35) → 55 → Failure');
	});

	it('keeps a secret roll between the roller and the GM', () => {
		const { send, heard } = game(40);
		send('alice', { t: 'roll', text: '.rah Spot' });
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

	it('comes back from its save as it was', () => {
		const { table, id, send } = game();
		send('alice', { t: 'move', id: id('Rope'), to: id('Backpack', 'Alice') });
		const back = new Table(JSON.parse(JSON.stringify(table.saved())));
		for (const p of ['gina', 'alice', 'bob']) expect(back.view(p, [])).toEqual(table.view(p, []));
	});
});

describe('a system', () => {
	it('is the table as it stands, without its people', () => {
		const { table, id, send } = game();
		send('gina', { t: 'field', id: id('Cultist'), key: 'HP', value: '-7' });
		send('gina', { t: 'seen', id: id('Torn page'), who: ['alice'] });
		send('alice', { t: 'move', id: id('Rope'), to: id('Backpack', 'Alice') });
		const { save } = send('gina', { t: 'save' });
		expect(JSON.stringify(save)).not.toMatch(/gina|"alice"|"bob"/);

		const opened = Table.create(JSON.parse(JSON.stringify(save)), 'dave');
		const plain = (t: Table, as: string) => {
			const { things } = t.view(as, []);
			const names = new Map(things.map((x) => [x.id, x.name]));
			return things.map((x) => [names.get(x.parent!), x.kind, x.name, x.x, x.y, x.fields]);
		};
		expect(plain(opened, 'dave').sort()).toEqual(plain(table, 'gina').sort());
		opened.join('alice');
		expect(opened.view('alice', []).things.map((t) => t.name)).not.toContain('Torn page');
	});

	it.each(Object.entries(SYSTEMS))('%s opens and writes back the same', (_, file) => {
		const { tree, dice } = readSystem(file);
		expect(writeSystem(tree, dice)).toEqual(file);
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
		const many = Array.from({ length: 1001 }, () => ({ kind: 'item', name: 'x' }));
		expect(() => open(room(...many))).toThrow('past 1000 things');
	});
});
