import { apply } from 'engine/sync';
import { describe, expect, it } from 'vitest';
import { CAPS } from './caps';
import { distinct, run } from './claude';
import { fieldOf } from './fields';
import type { ClientMessage, View, ViewField } from './protocol';
import { read } from './say';
import { readEntry, Table } from './table';
import { Claude, Page, room, sleep, start, wait, watch } from './testing/pages';

/** Gina's room: Bo is Bob's, and draws from Gina's Store; the Cultist is hidden from Bob. */
function game() {
	const holds = [
		{ kind: 'character', name: 'Bo', open: 'all', fields: { HP: [10, 12], Might: 4 } },
		{ kind: 'character', name: 'Ada', open: 'all', fields: { Might: 3 } },
		{ kind: 'character', name: 'Cultist', seen: 'gm', fields: { HP: [66, 66] } }
	];
	const file = { format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'R', holds } };
	const table = Table.create(file, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	const thing = (name: string) => table.tree.all().find((t) => t.name === name)!;
	const at = (name: string, label: string) => ({
		id: thing(name).id,
		field: fieldOf(thing(name), label)!.id
	});
	const by = (as: string, m: object) => {
		table.handle(as, m as ClientMessage);
		table.changes();
		table.settle();
	};
	by('gina', { t: 'owner', id: thing('Bo').id, owner: 'bob' });
	return { table, thing, at, by };
}
const list = (...m: object[]) => m as ClientMessage[];
const refusal = (act: () => unknown) => {
	try {
		act();
	} catch (e) {
		return e as { message: string; at?: number };
	}
	throw new Error('it was let through');
};

describe('a draft', () => {
	it('makes the same ids each time it is tried, and others in another draft', () => {
		const { table, thing } = game();
		const draft = list(
			{ t: 'add', parent: thing('Bo').id, kind: 'item' },
			{ t: 'addField', id: thing('Bo').id, label: 'Bag', text: '', kind: 'table' }
		);
		const made = (seed: string) => {
			const twin = table.twin();
			run(twin, 'bob', seed, draft);
			return JSON.stringify(twin.tree.all());
		};
		expect(made('a')).toBe(made('a'));
		expect(made('a')).not.toBe(made('b'));
		expect(new Set(made('a').match(/"id":"[^"]+"/g)).size).toBeGreaterThan(8);
	});

	it('fills a thousand rows as one change, with the same ids each time', () => {
		const { table, thing, at, by } = game();
		by('gina', { t: 'addField', id: thing('Cultist').id, label: 'Foes', text: '', kind: 'table' });
		for (const name of ['HP', 'AC', 'Attack', 'Notes'])
			by('gina', { t: 'addColumn', ...at('Cultist', 'Foes'), name, kind: 'text' });
		const before = JSON.stringify(table.tree.all());
		const columns = fieldOf(thing('Cultist'), 'Foes')!.columns!;
		const rows = Array.from({ length: 1000 }, (_, i) => ({
			cells: Object.fromEntries(columns.map((c) => [c.id, `${c.name} ${i}`]))
		}));
		const draft = list({ t: 'fillRows', ...at('Cultist', 'Foes'), rows });
		const made = (seed: string) => {
			const twin = table.twin();
			run(twin, 'gina', seed, draft);
			return JSON.stringify(twin.tree.all());
		};
		const once = made('a');
		expect(made('a')).toBe(once);
		expect(made('b')).not.toBe(once);

		const { result, lines } = run(table, 'gina', 'a', draft);
		expect(JSON.stringify(table.tree.all())).toBe(once);
		expect(lines('gina').map((w) => read(w))).toEqual(['Cultist: 1000 rows added to Foes']);
		expect(lines('bob')).toEqual(['']);
		expect(readEntry(result.log!, 'bob')).toBeUndefined();
		const { step } = table.changes();
		table.settle();
		const kept = fieldOf(thing('Cultist'), 'Foes')!.value as readonly { id: string }[];
		expect(new Set(kept.map((r) => r.id)).size).toBe(1000);
		expect(table.takeBack('gina', step, false)).toBe(true);
		table.changes();
		table.settle();
		expect(JSON.stringify(table.tree.all())).toBe(before);
	});

	it('leaves the table it was tried on a twin of untouched', () => {
		const { table, thing } = game();
		const was = JSON.stringify([table.tree.all(), table.about, table.view('bob')]);
		run(table.twin(), 'bob', 's', list({ t: 'rename', id: thing('Bo').id, name: 'Bram' }));
		expect(JSON.stringify([table.tree.all(), table.about, table.view('bob')])).toBe(was);
		expect(table.changes().step.done).toEqual([]);
	});

	it('is one step: one line in each reader’s own words, and one undo', () => {
		const { table, thing, at } = game();
		const before = JSON.stringify(table.view('gina'));
		const { result, lines } = run(
			table,
			'gina',
			's',
			list(
				{ t: 'field', ...at('Bo', 'Might'), text: '5' },
				{ t: 'field', ...at('Cultist', 'HP'), text: '-60' },
				{ t: 'rename', id: thing('Cultist').id, name: 'Priest' },
				{ t: 'field', ...at('Bo', 'HP'), text: '-1' },
				{ t: 'field', ...at('Ada', 'Might'), text: '9' }
			)
		);
		const heard = (p: string) => read(readEntry(result.log!, p) ?? '');
		expect(result.log!.who).toBe('Gina (GM)');
		expect(heard('gina')).toMatch(/^with an agent: .*Might.*; .*; .*; and 2 more$/);
		expect(lines('gina').map((w) => read(w))[2]).toBe('Cultist is now Priest');
		expect(heard('bob')).toMatch(/^with an agent: [^;]*Might[^;]*; [^;]*HP[^;]*; [^;]*Ada[^;]*$/);
		expect(heard('bob')).not.toMatch(/Cultist|Priest|more/);
		expect(lines('bob').map((w) => !!w)).toEqual([true, false, false, true, true]);
		const { step } = table.changes();
		table.settle();
		expect(table.takeBack('gina', step, false)).toBe(true);
		table.changes();
		table.settle();
		expect(JSON.stringify(table.view('gina'))).toBe(before);
	});

	it('is done whole or not at all, and says which change was refused', () => {
		const { table, thing, at } = game();
		const no = refusal(() =>
			run(
				table,
				'bob',
				's',
				list(
					{ t: 'field', ...at('Bo', 'Might'), text: '5' },
					{ t: 'field', ...at('Ada', 'Might'), text: '9' }
				)
			)
		);
		expect(no).toMatchObject({ message: "Ada isn't yours to change.", at: 1 });
		table.rollback();
		expect(fieldOf(thing('Bo'), 'Might')!.value).toBe(4);
	});

	it('leaves no answer behind when it is refused', () => {
		const { table, thing, at, by } = game();
		by('bob', { t: 'addField', id: thing('Bo').id, label: 'Twice', text: '=Might * 2' });
		const twice = () =>
			fieldOf(
				table.view('bob').things.find((t) => t.name === 'Bo')!,
				'Twice'
			)!;
		expect(twice().value).toBe('8');
		const might = { t: 'field', ...at('Bo', 'Might'), text: '50' };
		// One that can't be read is looked at among the names there are, and so among the answers.
		const wrong = { t: 'addField', id: thing('Bo').id, label: 'X', text: '=(', kind: 'formula' };
		expect(refusal(() => run(table, 'bob', 's', list(might, wrong))).at).toBe(1);
		table.rollback();
		expect(twice().value).toBe('8');
	});

	it('holds only what is listed, and only so much', () => {
		const { table, thing, at } = game();
		const id = thing('Bo').id;
		for (const m of [
			{ t: 'press', id },
			{ t: 'say', text: '1d6' },
			{ t: 'seen', id, who: 'all' },
			{ t: 'open', id, who: 'all' },
			{ t: 'owner', id, owner: 'bob' },
			{ t: 'gm', id: 'bob', gm: true },
			{ t: 'mark', id, on: true },
			{ t: 'go', id },
			{ t: 'export' },
			{ t: 'save' },
			{ t: 'discord', link: 'https://a.example' },
			{ t: 'constructor' },
			{},
			null
		])
			expect(refusal(() => run(table, 'gina', 's', [m])).message, JSON.stringify(m)).toBe(
				"A draft can't hold that."
			);
		const many = Array(CAPS.draft + 1).fill({ t: 'field', ...at('Bo', 'Might'), text: '+1' });
		for (const wrong of [[], many, 'x', undefined])
			expect(refusal(() => run(table, 'gina', 's', wrong)).message).toMatch(/1 to 1000/);
		const huge = { t: 'field', ...at('Bo', 'Might'), text: 'x'.repeat(20_001) };
		expect(refusal(() => run(table, 'gina', 's', [huge])).message).toMatch(/20000 letters/);
	});

	it('says a line once, and how often', () => {
		expect(distinct(['a', '', 'b', 'a', 'a']).map((w) => read(w))).toEqual(['a (3 times)', 'b']);
	});

	it('says what the log keeps quiet about, unless nothing changed', () => {
		const { table, at } = game();
		const bar = { t: 'bar', ...at('Bo', 'HP'), on: false };
		const { result, lines } = run(table, 'bob', 's', list(bar, bar));
		expect(lines('gina').map((w) => read(w))).toEqual(['Bo: another look or place for HP', '']);
		expect(result.log).toBeUndefined();
	});

	it('names what gets another look or place, and nothing that stays', () => {
		const { table, thing, at, by } = game();
		const { id, field: hp } = at('Bo', 'HP');
		by('gina', { t: 'add', parent: id, kind: 'item', name: 'Rope' });
		const rope = thing('Rope').id;
		const box = { x: 0, y: 160, w: 160, h: 64 };
		const { lines } = run(
			table,
			'bob',
			's',
			list(
				{ t: 'place', id, at: [{ id: hp, box }] },
				{ t: 'place', id, at: [{ id: rope, tab: 'main', box }] },
				{
					t: 'place',
					id,
					at: [
						{ id: rope, box },
						{ id: hp, hideLabel: true }
					]
				},
				{ t: 'addTab', id, tab: 'notes', name: 'Notes' },
				{ t: 'moveTab', id, tab: 'notes', to: 0 },
				{ t: 'clear', id, ids: [rope] }
			)
		);
		expect(lines('gina').map((w) => read(w))).toEqual([
			'Bo: another look or place for HP',
			'Bo: another look or place for Rope',
			'Bo: another look or place for HP',
			'Bo: its tabs are now Main, Notes',
			'Bo: its tabs are now Notes, Main',
			'Bo: another look or place for Rope'
		]);
	});

	it('follows a source between its changes, and never counts that as its own', () => {
		const { table, thing, at, by } = game();
		by('gina', { t: 'addField', id: thing('Ada').id, label: 'Kit', text: 'Rope', kind: 'table' });
		const kit = fieldOf(thing('Ada'), 'Kit')!;
		const rowsOf = (name: string, label: string) =>
			fieldOf(thing(name), label)!.value as { id: string; cells: Record<string, unknown> }[];
		const name = kit.columns![0].id;
		by('gina', { t: 'addField', id: thing('Bo').id, label: 'Bag', text: '', kind: 'table' });
		const kit0 = at('Ada', 'Kit');
		by('gina', { t: 'drawFrom', ...at('Bo', 'Bag'), from: `${kit0.id}!${kit0.field}` });
		by('gina', { t: 'takeRow', ...at('Bo', 'Bag'), row: rowsOf('Ada', 'Kit')[0].id });
		by('gina', { t: 'owner', id: thing('Ada').id, owner: 'alice' });
		const column = fieldOf(thing('Bo'), 'Bag')!.columns![0].id;
		const row = rowsOf('Ada', 'Kit')[0].id;
		run(
			table,
			'alice',
			's',
			list(
				{ t: 'cell', ...at('Ada', 'Kit'), row, column: name, text: 'Cord' },
				{ t: 'field', ...at('Ada', 'Might'), text: '7' }
			)
		);
		expect(rowsOf('Bo', 'Bag')[0].cells[column]).toBe('Cord');
		const { step } = table.changes();
		table.settle();
		expect(step.done.filter((op) => op.p[1] === thing('Bo').id)).toEqual([]);
		// Bo isn't Alice's, so an undo that named his row would be refused.
		expect(table.takeBack('alice', step, false)).toBe(true);
		table.changes();
		table.settle();
		expect(rowsOf('Bo', 'Bag')[0].cells[column]).toBe('Rope');
	});
});

describe('a Claude in a room', () => {
	start();

	/** The GM and Bob, Bob's own character, and his Claude. */
	async function table() {
		const name = await room();
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.send({ t: 'owner', id: gina.thing('Bob').id, owner: 'bob' });
		await gina.send({ t: 'seen', id: gina.thing('Cultist').id, who: [] });
		await bob.until(() => !bob.thing('Cultist'));
		const key = await Claude.key(bob);
		return { name, gina, bob, key, claude: await Claude.open(name, key) };
	}
	const rename = (page: { view: View }, name: string, to: string) =>
		list({ t: 'rename', id: page.view.things.find((t) => t.name === name)!.id, name: to });

	it('sees what its person sees, and is never counted as here', async () => {
		const { name, gina, bob, claude } = await table();
		await bob.until(() => bob.view.claude === true);
		expect(claude.view).toEqual(bob.view);
		expect(gina.online.sort()).toEqual(['bob', 'gina']);
		bob.close();
		await gina.until(() => gina.online.length === 1);
		await gina.hit('Bob', '-1');
		const bob2 = await Page.open(name, 'bob');
		expect(claude.view.things).toEqual(bob2.view.things);
		expect(claude.view.things.some((t) => t.name === 'Cultist')).toBe(false);
		expect(gina.view).not.toHaveProperty('claude');
	});

	it('tries a draft that nobody hears of', async () => {
		const { gina, bob, claude } = await table();
		const heard = [gina.got.length, bob.got.length];
		const got = await claude.ask({ t: 'try', draft: 'draft-01', list: rename(bob, 'Bob', 'Bram') });
		if (got.t !== 'tried') throw new Error(JSON.stringify(got));
		expect(got.lines.map((w) => read(w))).toHaveLength(1);
		const view = structuredClone(claude.view);
		for (const op of got.ops) apply(view, op);
		expect(view.things.some((t) => t.name === 'Bram')).toBe(true);
		await wait(50);
		expect([gina.got.length, bob.got.length]).toEqual(heard);
		expect(gina.thing('Bob')).toBeTruthy();
	});

	it('lands a GM’s draft at once, as one step', async () => {
		const { name, gina, bob } = await table();
		const claude = await Claude.open(name, await Claude.key(gina));
		const land = { draft: 'draft-01', list: rename(gina, 'Bob', 'Bram'), asked: 'x' };
		expect(await claude.ask({ t: 'land', ...land })).toMatchObject({ t: 'landed', waits: false });
		await bob.until(() => !!bob.thing('Bram'));
		expect(gina.lines().at(-1)).toMatch(/^Gina \(GM\): with an agent: /);
		const lines = gina.log.length;
		// Sent again, as after a lost answer.
		expect(await claude.ask({ t: 'land', ...land })).toMatchObject({ t: 'landed', waits: false });
		expect(gina.log).toHaveLength(lines);
		await gina.send({ t: 'undo' });
		expect(gina.thing('Bob')).toBeTruthy();
		expect(await claude.refused({ t: 'undo', draft: 'draft-01' })).toBe('Nothing to take back.');
	});

	it('fills a thousand rows of a hidden table that no player is sent a word of', async () => {
		const { name, gina, bob } = await table();
		const claude = await Claude.open(name, await Claude.key(gina));
		const { id } = gina.thing('Cultist');
		await gina.send({ t: 'addField', id, label: 'Foes', text: '', kind: 'table' });
		const foes = () => fieldOf(gina.thing('Cultist'), 'Foes')! as unknown as ViewField;
		for (const name of ['HP', 'AC', 'Attack', 'Notes'])
			await gina.send({ t: 'addColumn', id, field: foes().id, name, kind: 'text' });
		const rows = Array.from({ length: 1000 }, (_, i) => ({
			cells: Object.fromEntries(foes().columns!.map((c) => [c.id, `Secret ${c.name} ${i}`]))
		}));
		const fill = list({ t: 'fillRows', id, field: foes().id, rows });
		const sent = bob.got.length;

		const tried = await claude.ask({ t: 'try', draft: 'draft-01', list: fill });
		if (tried.t !== 'tried') throw new Error(JSON.stringify(tried));
		expect(tried.lines.map((w) => read(w))).toEqual(['Cultist: 1000 rows added to Foes']);
		expect(foes().value).toEqual([]);
		const landed = await claude.ask({ t: 'land', draft: 'draft-01', list: fill, asked: '' });
		expect(landed).toMatchObject({ t: 'landed', waits: false });
		await gina.until(() => (foes().value as unknown[]).length === 1000);
		expect(gina.lines().at(-1)).toMatch(/with an agent: Cultist: 1000 rows added to Foes$/);
		expect(await gina.send({ t: 'undo' })).toBeUndefined();
		expect(foes().value).toEqual([]);

		await gina.hit('Bob', '-1');
		await bob.until(() => bob.got.length > sent);
		expect(bob.got.slice(sent), 'only the blow').toHaveLength(1);
		expect(JSON.stringify(bob.got)).not.toMatch(/Secret|Foes|rows/);
	});

	it('undoes its own draft, whatever its person did since', async () => {
		const { name, gina } = await table();
		const claude = await Claude.open(name, await Claude.key(gina));
		await claude.ask({ t: 'land', draft: 'draft-01', list: rename(gina, 'Bob', 'Bram') });
		await gina.hit('Bram', '-3');
		const hp = gina.hp('Bram');
		expect(await claude.refused({ t: 'undo', draft: 'draft-01' })).toBeUndefined();
		await gina.until(() => !!gina.thing('Bob'));
		expect(gina.hp('Bob')).toBe(hp);
	});

	it('has a player’s draft wait for a GM, who applies it or turns it down', async () => {
		const { gina, bob, claude } = await table();
		const ask = (draft: string, to: string) =>
			claude.ask({ t: 'land', draft, list: rename(bob, 'Bob', to), asked: 'Call me ' + to });
		expect(await ask('draft-01', 'Bram')).toMatchObject({ t: 'landed', waits: true });
		await gina.until(() => gina.view.asks.length === 1);
		expect(gina.view.asks[0]).toMatchObject({ who: 'bob', asked: 'Call me Bram' });
		expect(gina.view.asks[0].lines).toHaveLength(1);
		expect(gina.thing('Bob')).toBeTruthy();

		// A new one takes its place, so the one the GM was reading can't be agreed to by mistake.
		await ask('draft-02', 'Brim');
		await gina.until(() => gina.view.asks[0].id === 'draft-02');
		expect(await gina.send({ t: 'settle', id: 'draft-01', apply: true })).toBe('That is gone.');
		expect(await gina.send({ t: 'settle', id: 'draft-02', apply: false })).toBeUndefined();
		expect(gina.view.asks).toEqual([]);
		await claude.until(() => claude.view.asks[0].came === 'refused');
		expect(gina.thing('Bob')).toBeTruthy();

		await ask('draft-03', 'Brom');
		expect(await gina.send({ t: 'settle', id: 'draft-03', apply: true })).toBeUndefined();
		await bob.until(() => bob.view.asks[0]?.came === 'applied');
		expect(bob.thing('Brom')).toBeTruthy();
		expect(gina.lines().at(-1)).toMatch(/^Bob: with an agent: /);
		await gina.send({ t: 'undo' });
		expect(gina.thing('Bob')).toBeTruthy();
		expect(gina.log.at(-1)).toMatchObject({ who: 'Bob', undone: true });
	});

	it('lets only a GM settle, and only its maker take it back', async () => {
		const { name, gina, bob, claude } = await table();
		const alice = await Page.open(name, 'alice');
		await claude.ask({ t: 'land', draft: 'draft-01', list: rename(bob, 'Bob', 'Bram'), asked: '' });
		const settle = { t: 'settle', id: 'draft-01', apply: true } as const;
		const withdraw = { t: 'withdraw', id: 'draft-01' } as const;
		expect(await bob.send(settle)).toBe('Only the GM can do that.');
		expect(await claude.refused(settle)).toBe("A draft can't hold that.");
		expect(await alice.send(settle)).toBe('Only the GM can do that.');
		expect(await alice.send(withdraw)).toBe('That is gone.');
		expect(await gina.send(withdraw)).toBe('That is gone.');
		expect(alice.view.asks).toEqual([]);
		expect(JSON.stringify(alice.got)).not.toContain('Bram');
		expect(await claude.refused(withdraw)).toBeUndefined();
		await gina.until(() => gina.view.asks.length === 0);
		expect(await gina.send(settle)).toBe('That is gone.');
		expect(gina.thing('Bob')).toBeTruthy();
	});

	it('does by its person’s rights as they are when a GM agrees', async () => {
		const { gina, bob, claude } = await table();
		await claude.ask({ t: 'land', draft: 'draft-01', list: rename(bob, 'Bob', 'Bram'), asked: '' });
		await gina.send({ t: 'owner', id: gina.thing('Bob').id, owner: null });
		const settle = { t: 'settle', id: 'draft-01', apply: true } as const;
		expect(await gina.send(settle)).toMatch(/isn't yours to change|gone/);
		expect(gina.view.asks, 'it still waits').toHaveLength(1);
		expect(gina.thing('Bob')).toBeTruthy();
	});

	it('is sent nothing of a hidden thing, even by its id', async () => {
		const { gina, bob, claude } = await table();
		const { id, fields } = gina.thing('Cultist');
		const his = bob.thing('Bob').id;
		const from = claude.got.length;
		for (const m of [
			{ t: 'rename', id, name: 'x' },
			{ t: 'field', id, field: fields[0].id, text: '1' },
			{ t: 'move', id, to: his },
			{ t: 'copy', id },
			{ t: 'add', parent: id, kind: 'item' }
		])
			expect(await claude.refused({ t: 'try', draft: 'draft-01', list: [m] })).toBe(
				'That is gone.'
			);
		const spy = [
			{ t: 'addField', id: his, label: 'Spy', text: '=Cultist!HP.cur' },
			{ t: 'addField', id: his, label: 'Spy2', text: `={${id}}!HP.cur` }
		];
		const tried = await claude.ask({ t: 'try', draft: 'draft-01', list: spy.slice(0, 1) });
		expect(JSON.stringify(tried)).toMatch(/#REF!|#NAME\?|can't be read/);
		await claude.ask({ t: 'try', draft: 'draft-01', list: spy.slice(1) });
		await claude.ask({ t: 'land', draft: 'draft-02', list: spy.slice(0, 1), asked: 'x' });
		await gina.send({ t: 'settle', id: 'draft-02', apply: true });
		await gina.hit('Cultist', '-1');
		await wait(50);
		const spied = bob.view.things
			.find((t) => t.name === 'Bob')!
			.fields.find((f) => f.label === 'Spy');
		if (spied) expect(JSON.stringify(spied)).toMatch(/#REF!|#NAME\?/);
		const sent = JSON.stringify(claude.got.slice(from));
		const secret = JSON.stringify(fields.map((f) => f.value));
		expect(sent).not.toContain(id);
		expect(sent).not.toContain(secret.slice(1, -1));
	});

	it('opens for its own key alone', async () => {
		const { name, gina, bob, key, claude } = await table();
		const other = await room();
		await Page.open(other, 'bob');
		const wrong = key.slice(0, -1) + (key.endsWith('0') ? '1' : '0');
		for (const [at, k] of [
			[other, key],
			[name, wrong],
			[name, 'f'.repeat(64)]
		]) {
			const c = await Claude.open(at, k);
			expect([c.closed > 0, c.got], k).toEqual([true, []]);
		}
		const newer = await Claude.key(bob);
		await claude.until(() => claude.got.at(-1)!.t === 'over' && !claude.open);
		const second = await Claude.open(name, newer);
		expect(second.view.me.id).toBe('bob');
		await bob.send({ t: 'claude', on: false });
		await second.until(() => second.got.at(-1)!.t === 'over' && !second.open);
		await bob.until(() => bob.view.claude === undefined);
		await gina.hit('Bob', '-1');
		await bob.until(() => bob.hp('Bob') === gina.hp('Bob'));
		expect([claude, second].map((c) => c.got.at(-1)!.t)).toEqual(['over', 'over']);
		expect(JSON.stringify([gina.got, bob.view, bob.log])).not.toMatch(
			new RegExp(`${key}|${newer}`)
		);
	});

	it('takes nothing on its socket but a draft', async () => {
		const { gina, bob, claude } = await table();
		const heard = gina.got.length;
		for (const m of [
			rename(bob, 'Bob', 'Bram')[0],
			{ t: 'claude', on: true },
			{ t: 'redo' },
			{ t: 'try', list: rename(bob, 'Bob', 'Bram') },
			{ t: 'try', draft: 'x y', list: rename(bob, 'Bob', 'Bram') },
			{ t: 'try', draft: 'draft-01' }
		])
			expect(await claude.refused(m), JSON.stringify(m)).toBeTruthy();
		await claude.ask({ t: 'try', draft: 'draft-01', list: [], live: 'drag', seat: { open: [] } });
		expect(gina.got.length).toBe(heard);
		// A page may not send under a landing's name, or it could stand in for one.
		bob.live({ t: 'undo', mid: 'claude bob draft-01' } as never);
		await gina.hit('Bob', '-1');
		expect(bob.got.some((m) => m.t === 'ack' && m.mid.startsWith('claude '))).toBe(false);
	});

	it('is cut off when it sends without end', async () => {
		const { gina, claude, bob } = await table();
		const list = Array(300).fill(rename(bob, 'Bob', 'Bram')[0]);
		for (let i = 0; i < 60 && !claude.closed; i++)
			await claude.ask({ t: 'try', draft: 'draft-01', list });
		expect(claude.closed).toBe(4429);
		expect(await gina.hit('Bob', '-1')).toBeUndefined();
	});

	it('leaves a room asleep, and what waits outlives that', async () => {
		const { name, gina, bob, claude } = await table();
		await claude.ask({
			t: 'land',
			draft: 'draft-01',
			list: rename(bob, 'Bob', 'Bram'),
			asked: 'x'
		});
		await gina.until(() => gina.view.asks.length === 1);
		bob.close();
		await gina.until(() => gina.online.length === 1);
		await sleep(name);
		const { woke } = await watch(name);
		const again = await claude.ask({ t: 'try', draft: 'draft-02', list: rename(bob, 'Bob', 'B') });
		expect(again.t).toBe('tried');
		expect((await watch(name)).woke).toBe(woke + 1);
		expect(await gina.send({ t: 'settle', id: 'draft-01', apply: true })).toBeUndefined();
		await claude.until(() => claude.view.asks[0]?.came === 'applied');
		expect(claude.view.things.some((t) => t.name === 'Bram')).toBe(true);
	});
});
