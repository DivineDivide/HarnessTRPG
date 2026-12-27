import { describe, expect, it } from 'vitest';
import { run } from '../claude';
import { fieldOf } from '../fields';
import type { ClientMessage, ViewField } from '../protocol';
import { read } from '../say';
import { writeSystem, type AnyFile } from '../system';
import { readEntry, Table, type Kept } from '../table';

const PEOPLE = ['gina', 'alice', 'bob'];
const ROWS = { fire: 'Fireseed', blast: 'Blastwave', ice: 'Icewall', storm: 'Stormcall' };
const upgrades = (more: object = {}, name: object = {}) => ({
	...{ id: 'upgrades', label: 'Upgrades', kind: 'table' },
	columns: [
		{ id: 'name', name: 'Name', kind: 'text', ...name },
		{ id: 'known', name: 'Known', kind: 'text' }
	],
	value: Object.entries(ROWS).map(([id, name]) => ({
		id: `row${id}`,
		cells: { name, known: id === 'ice' ? 'no' : 'yes' }
	})),
	...more
});

/**
 * Gina's room. Ada is Alice's and Bo is Bob's, both open to all. The Vault is Gina's own and the
 * Shop is open to all: each has a table of upgrades.
 */
function game({ ada = [], shop = upgrades() }: { ada?: object[]; shop?: object } = {}) {
	const room = {
		kind: 'room',
		name: 'R',
		holds: [
			{
				kind: 'character',
				name: 'Ada',
				open: 'all',
				fields: [
					{ id: 'path', label: 'Path', kind: 'tree' },
					{ id: 'hp', label: 'HP', kind: 'number', value: 5 },
					{ id: 'says', label: 'Says', kind: 'formula' },
					...ada
				]
			},
			{ kind: 'character', name: 'Bo', open: 'all', fields: { Luck: 3 } },
			{ kind: 'note', name: 'Vault', seen: 'gm', fields: [upgrades()] },
			{ kind: 'note', name: 'Shop', open: 'all', fields: [shop] }
		]
	};
	let table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	table.settle();
	const steps: Record<string, Kept> = {};
	/** Does it as this person, and gives the line of the log that each person got. */
	const send = (as: string, m: object): Record<string, string> => {
		try {
			const { log, pressed, reply } = table.handle(as, m as ClientMessage);
			const { step } = table.changes();
			const kept = { ...step, ...(pressed && { pressed }) };
			table.settle();
			if (step.done.length) steps[as] = JSON.parse(JSON.stringify(kept)) as Kept;
			const lines = PEOPLE.map((p) => [p, (log && read(readEntry(log, p) ?? '')) || '']);
			const failed = reply?.t === 'error' ? [['error', read(reply.message)]] : [];
			return Object.fromEntries([...lines, ...failed]);
		} catch (e) {
			table.rollback();
			throw e;
		}
	};
	const thing = (name: string, as = 'gina') => table.view(as).things.find((t) => t.name === name)!;
	const field = (as: string, label = 'Path', name = 'Ada') =>
		fieldOf(thing(name, as), label) as ViewField;
	const at = (label = 'Path', name = 'Ada') => ({
		id: thing(name).id,
		field: field('gina', label, name).id
	});
	const from = (name: string) => `${thing(name).id}!upgrades`;
	send('gina', { t: 'owner', id: thing('Ada').id, owner: 'alice' });
	send('gina', { t: 'owner', id: thing('Bo').id, owner: 'bob' });
	const g = {
		thing,
		field,
		at,
		from,
		send,
		/** All that this person is sent but the Shop, whose rows have the names that the Vault's have. */
		sent: (as: string) => {
			const { things, ...rest } = table.view(as);
			return JSON.stringify([rest, things.filter((t) => t.name !== 'Shop')]);
		},
		table: () => table,
		undo(as: string, again = false) {
			const did = table.takeBack(as, steps[as], again);
			table.changes();
			table.settle();
			return did;
		},
		/** Blastwave and Icewall below Fireseed; Stormcall is on no tree. */
		grow(as: string, name: string) {
			send(as, { t: 'treeFrom', ...at(), from: from(name) });
			send(as, { t: 'hang', ...at(), row: 'rowfire', parent: '' });
			send(as, { t: 'hang', ...at(), row: 'rowblast', parent: 'rowfire' });
			send(as, { t: 'hang', ...at(), row: 'rowice', parent: 'rowfire' });
		},
		hang: (as: string, row: string, parent: unknown) =>
			send(as, { t: 'hang', ...at(), row, parent }),
		pick: (as: string, row: string) => send(as, { t: 'node', ...at(), row }),
		says: (as: string, text: string, label = 'Says', name = 'Ada') =>
			send(as, { t: 'formula', ...at(label, name), part: 'formula', text }),
		rule(as: string, on: object, press: string, line: string, cond = '') {
			send(as, { t: 'addRule', ...on, when: { press } });
			const { id, field: f } = on as { id: string; field: string };
			const has = table.view('gina').things.find((t) => t.id === id)!;
			const rule = has.fields.find((x) => x.id === f)!.rules!.at(-1)!.id;
			send(as, { t: 'ruleText', ...on, rule, line: 0, text: line });
			if (cond) send(as, { t: 'ruleText', ...on, rule, text: cond });
		},
		/** The table as its file has it, opened again. */
		reopen() {
			const { tree, about } = table;
			const file = JSON.parse(JSON.stringify(writeSystem(tree, about.dice)));
			table = Table.create(file, { id: 'gina', name: 'Gina' });
			table.settle();
		}
	};
	return g;
}

/** Whatever could tell of the table that a tree draws. */
const TRACES = [...Object.keys(ROWS).map((id) => `row${id}`), ...Object.values(ROWS)];
const traces = (s: string) => TRACES.filter((x) => s.includes(x));

describe('a tree of a table’s rows', () => {
	it('is sent as its nodes to whoever may read the table, and its loose rows to its editors', () => {
		const g = game();
		g.grow('alice', 'Shop');
		const nodes = [
			{ id: 'rowfire', name: 'Fireseed', parent: null },
			{ id: 'rowblast', name: 'Blastwave', parent: 'rowfire' },
			{ id: 'rowice', name: 'Icewall', parent: 'rowfire' }
		];
		const loose = [{ id: 'rowstorm', name: 'Stormcall' }];
		const parents = { rowfire: '', rowblast: 'rowfire', rowice: 'rowfire' };
		for (const p of ['gina', 'alice'])
			expect(g.field(p)).toMatchObject({ nodes, loose, parents, value: '', from: g.from('Shop') });
		expect(g.field('bob')).toMatchObject({ nodes, parents, value: '' });
		expect(g.field('bob')).not.toHaveProperty('loose');
	});

	it('gives nothing of a table that its reader may not read, not even that it has rows', () => {
		const g = game();
		expect(g.send('gina', { t: 'treeFrom', ...g.at(), from: g.from('Vault') })).toEqual({
			gina: 'Ada: Path now draws on Vault: Upgrades',
			alice: 'Ada: Path changed',
			bob: ''
		});
		const [alice, bob] = [g.sent('alice'), g.sent('bob')];
		expect(g.hang('gina', 'rowfire', '')).toMatchObject({ alice: '', bob: '' });
		g.hang('gina', 'rowblast', 'rowfire');
		g.hang('gina', 'rowice', 'rowfire');
		expect(g.pick('gina', 'rowblast')).toEqual({
			gina: 'Ada: Path — → Blastwave',
			alice: '',
			bob: ''
		});
		// The same view, so nothing was sent.
		expect([g.sent('alice'), g.sent('bob')]).toEqual([alice, bob]);
		expect(traces(alice + bob)).toEqual([]);
		expect(g.field('alice')).toMatchObject({ value: '', from: '#REF!' });
		for (const key of ['nodes', 'loose', 'parents'])
			expect(g.field('alice')).not.toHaveProperty(key);
		expect(g.field('gina').nodes).toHaveLength(3);
		const { reply } = g.table().handle('alice', { t: 'export', id: g.thing('Ada').id });
		expect(traces(JSON.stringify(reply))).toEqual([]);
	});

	it('refuses who may not read its table alike, whatever row they guess', () => {
		const g = game();
		g.grow('gina', 'Vault');
		const why = "The table it draws on isn't there any more.";
		for (const row of ['rowfire', 'guess', '']) {
			expect(() => g.pick('alice', row)).toThrow(why);
			expect(() => g.hang('alice', row, null)).toThrow(why);
			expect(() => g.hang('alice', 'rowice', row)).toThrow(why);
		}
		for (const from of [g.from('Vault'), 'abcdefghij!upgrades'])
			expect(() => g.send('alice', { t: 'treeFrom', ...g.at(), from })).toThrow('That is gone.');
	});

	it('is changed only by those who may change its thing', () => {
		const g = game();
		g.grow('alice', 'Shop');
		const why = "Ada isn't yours to change.";
		expect(() => g.pick('bob', 'rowfire')).toThrow(why);
		expect(() => g.hang('bob', 'rowfire', null)).toThrow(why);
		expect(() => g.send('bob', { t: 'treeFrom', ...g.at(), from: '' })).toThrow(why);
		expect(() => g.send('alice', { t: 'node', ...g.at('HP'), row: '' })).toThrow('another kind');
	});

	it('hides with the field it draws on, also on the same thing', () => {
		const own = upgrades({ showIf: '{GM}@hp>9' });
		const g = game({ ada: [own] });
		g.grow('alice', 'Ada');
		g.pick('alice', 'rowice');
		expect(g.field('alice').nodes).toHaveLength(3);
		expect(traces(g.sent('bob'))).toEqual([]);
		g.send('alice', { t: 'field', ...g.at('HP'), text: '10' });
		expect(g.field('bob')).toMatchObject({ value: 'rowice' });
		expect(g.field('bob').nodes).toHaveLength(3);
	});

	it('names no row whose name its reader isn’t shown', () => {
		const g = game({ shop: upgrades({}, { showIf: '{GM}@known="yes"' }) });
		g.grow('alice', 'Shop');
		const names = (p: string) => g.field(p).nodes!.map((n) => n.name);
		expect(names('gina')).toEqual(['Fireseed', 'Blastwave', 'Icewall']);
		expect(names('bob')).toEqual(['Fireseed', 'Blastwave', '']);
		expect(g.pick('alice', 'rowice')).toMatchObject({
			gina: 'Ada: Path — → Icewall',
			bob: 'Ada: Path — → a row'
		});
		g.says('alice', '=Path');
		expect(g.field('alice', 'Says').value).toBe('#REF!');
	});
});

describe('hanging a row', () => {
	it('puts it below another, at the root or off the tree, and says so', () => {
		const g = game();
		g.grow('alice', 'Shop');
		const told = (line: string) => ({ gina: line, alice: line, bob: line });
		expect(g.hang('alice', 'rowstorm', 'rowice')).toEqual(
			told('Ada: Path: Stormcall hangs from Icewall')
		);
		expect(g.hang('alice', 'rowstorm', '')).toEqual(told('Ada: Path: Stormcall is a root'));
		expect(g.hang('alice', 'rowstorm', '')).toEqual(told(''));
		expect(g.hang('alice', 'rowstorm', null)).toEqual(told('Ada: Path: Stormcall is off the tree'));
		expect(g.field('alice').loose).toEqual([{ id: 'rowstorm', name: 'Stormcall' }]);
	});

	it('refuses a row below itself or its own child, and what isn’t there', () => {
		const g = game();
		g.grow('alice', 'Shop');
		g.hang('alice', 'rowstorm', 'rowblast');
		const was = g.field('alice').parents;
		for (const below of ['rowfire', 'rowblast', 'rowstorm'])
			expect(() => g.hang('alice', 'rowfire', below)).toThrow("Fireseed can't hang below itself.");
		g.hang('alice', 'rowice', null);
		g.undo('alice');
		for (const [row, parent] of [
			['gone', ''],
			['rowice', 'gone'],
			['rowice', undefined],
			['rowice', 0]
		] as const)
			expect(() => g.hang('alice', row, parent)).toThrow('That is gone.');
		expect(g.field('alice').parents).toEqual(was);
	});

	it('hangs none from a row that is off the tree', () => {
		const g = game();
		g.grow('alice', 'Shop');
		expect(() => g.hang('alice', 'rowice', 'rowstorm')).toThrow('That is gone.');
	});

	it('is taken back apart from what another hung meanwhile', () => {
		const g = game();
		g.send('alice', { t: 'treeFrom', ...g.at(), from: g.from('Shop') });
		g.hang('alice', 'rowfire', '');
		g.hang('gina', 'rowice', '');
		expect(g.undo('alice')).toBe(true);
		expect(g.field('gina').parents).toEqual({ rowice: '' });
	});

	it('keeps what hung from a row that is deleted, and forgets that it was picked', () => {
		const g = game();
		g.grow('gina', 'Shop');
		g.pick('gina', 'rowfire');
		g.says('gina', '=Path');
		g.send('gina', { t: 'removeRow', ...g.at('Upgrades', 'Shop'), row: 'rowfire' });
		expect(g.field('bob')).toMatchObject({ value: '', parents: { rowblast: '', rowice: '' } });
		expect(g.field('bob', 'Says').value).toBe('0');
		g.undo('gina');
		expect(g.field('bob')).toMatchObject({ value: 'rowfire', parents: { rowice: 'rowfire' } });
	});
});

describe('picking a row', () => {
	it('says from what to what, sets off a rule, and is one step to take back', () => {
		const g = game();
		g.grow('alice', 'Shop');
		g.rule('alice', g.at('HP'), g.at().field, 'HP += 2', 'Path="Icewall"');
		g.pick('alice', 'rowfire');
		expect(g.field('alice', 'HP').value).toBe(5);
		const line = 'Ada: Path Fireseed → Icewall · Ada: HP 5 → 7';
		expect(g.pick('alice', 'rowice')).toEqual({ gina: line, alice: line, bob: line });
		for (const p of PEOPLE)
			expect([g.field(p).value, g.field(p, 'HP').value]).toEqual(['rowice', 7]);
		expect(g.undo('alice')).toBe(true);
		expect([g.field('bob').value, g.field('bob', 'HP').value]).toEqual(['rowfire', 5]);
		expect(g.undo('alice', true)).toBe(true);
		expect([g.field('bob').value, g.field('bob', 'HP').value]).toEqual(['rowice', 7]);
	});

	it('picks none with a blank row, which its rules hear too', () => {
		const g = game();
		g.grow('alice', 'Shop');
		g.rule('alice', g.at('HP'), g.at().field, 'HP += 1');
		g.pick('alice', 'rowice');
		expect(g.pick('alice', 'rowice')).toMatchObject({ gina: '' });
		expect(g.pick('alice', '')).toMatchObject({
			bob: 'Ada: Path Icewall → — · Ada: HP 6 → 7'
		});
		expect(g.field('bob').value).toBe('');
		expect(() => g.pick('alice', 'gone')).toThrow('That is gone.');
	});

	it('is heard from another thing by whoever may read its table, and no one else', () => {
		const g = game();
		const press = `${g.thing('Ada').id}!${g.at().field}`;
		const luck = () => g.at('Luck', 'Bo');
		const add = () => g.send('bob', { t: 'addRule', ...luck(), when: { press } });
		expect(add).toThrow('That is gone.');
		g.grow('gina', 'Vault');
		expect(add).toThrow('That is gone.');
		g.grow('gina', 'Shop');
		g.rule('bob', luck(), press, 'Luck += 1');
		expect(g.pick('alice', 'rowfire')).toMatchObject({
			bob: 'Ada: Path — → Fireseed · Bo: Luck 3 → 4'
		});
		// On a table he may not read, that something was picked is no news of his.
		g.send('gina', { t: 'treeFrom', ...g.at(), from: g.from('Vault') });
		expect(g.pick('gina', 'rowice')).toMatchObject({ alice: '', bob: '' });
		expect(g.field('bob', 'Luck', 'Bo').value).toBe(4);
	});

	it('is not heard on its own thing by one who may not read its table', () => {
		const g = game();
		g.grow('gina', 'Shop');
		g.rule('alice', g.at('HP'), g.at().field, 'HP += 1');
		g.send('gina', { t: 'treeFrom', ...g.at(), from: g.from('Vault') });
		expect(g.pick('gina', 'rowice')).toMatchObject({ gina: 'Ada: Path — → Icewall', alice: '' });
		expect(g.field('alice', 'HP').value).toBe(5);
	});

	it('changes nothing when a rule it sets off fails', () => {
		const g = game();
		g.grow('alice', 'Shop');
		g.rule('alice', g.at('HP'), g.at().field, 'HP += 1/0');
		const { alice, error } = g.pick('alice', 'rowice');
		expect(alice).toMatch(/^Ada: Path changed nothing · Ada: the rule on HP failed/);
		expect(error).toMatch(/the rule on HP failed/);
		expect([g.field('bob').value, g.field('bob', 'HP').value]).toEqual(['', 5]);
	});

	it('is taken back only by one who may still change its thing', () => {
		const g = game();
		g.grow('alice', 'Shop');
		g.pick('alice', 'rowice');
		g.send('gina', { t: 'owner', id: g.thing('Ada').id, owner: 'bob' });
		expect(() => g.undo('alice')).toThrow("Ada isn't yours to change any more.");
		g.table().rollback();
		expect(g.field('bob').value).toBe('rowice');
	});
});

describe('a formula that reads a tree', () => {
	it('gets the picked row’s name', () => {
		const g = game();
		g.grow('alice', 'Shop');
		g.says('alice', '=Path&"!"');
		expect(g.field('bob', 'Says').value).toBe('!');
		g.pick('alice', 'rowblast');
		expect(g.field('bob', 'Says').value).toBe('Blastwave!');
		g.send('bob', {
			...{ t: 'addField', id: g.thing('Bo').id, label: 'Hers', kind: 'formula' },
			text: '=Ada!Path'
		});
		expect(g.field('alice', 'Hers', 'Bo').value).toBe('Blastwave');
	});

	it('gets none of a table hidden from those it would tell, picked or not', () => {
		const g = game();
		g.grow('gina', 'Vault');
		g.says('alice', '=Path');
		expect(g.field('alice', 'Says').value).toBe('#REF!');
		g.pick('gina', 'rowblast');
		expect(g.field('alice', 'Says').value).toBe('#REF!');
		// It names the tree and not the Vault, so Gina would not know that it tells of that.
		g.says('gina', '=Path&"!"');
		expect(g.field('alice', 'Says').value).toBe('#REF!');
		expect(traces(g.sent('alice'))).toEqual([]);
		g.send('gina', {
			...{ t: 'addField', id: g.thing('Vault').id, label: 'Hers', kind: 'formula' },
			text: '=Ada!Path'
		});
		expect(g.field('gina', 'Hers', 'Vault').value).toBe('Blastwave');
	});

	it('reads the table beside it, as a rule there does, on a thing that nobody owns or may open', () => {
		const file: AnyFile = {
			format: 2,
			dice: 'DiceBot',
			room: {
				kind: 'room',
				name: 'R',
				holds: [
					{
						...{ id: 'chest', kind: 'item', name: 'Chest', open: 'owner' },
						fields: [
							upgrades() as never,
							{
								...{ id: 'path', label: 'Path', kind: 'tree', value: 'rowice' },
								from: 'chest!upgrades',
								parents: { rowice: '' }
							},
							{ label: 'Says', kind: 'formula', formula: '@path' },
							{
								...{ id: 'picks', label: 'Picks', kind: 'number', value: 0 },
								rules: [{ id: 'a', when: { press: 'path' }, then: ['@picks += 1'] }]
							}
						]
					}
				]
			}
		};
		const table = Table.create(file, { id: 'gina', name: 'Gina' });
		const chest = () => table.view('gina').things.find((t) => t.name === 'Chest')!;
		expect(fieldOf(chest(), 'Says')!.value).toBe('Icewall');
		table.handle('gina', { t: 'node', id: chest().id, field: 'path', row: 'rowfire' });
		expect(['Says', 'Picks'].map((x) => fieldOf(chest(), x)!.value)).toEqual(['Fireseed', 1]);
	});

	it('is what dice text names, as far as those who hear the roll may read it', () => {
		const three = { id: 'rowice', cells: { name: '3' } };
		const g = game({ shop: upgrades({ value: [three] }) });
		g.send('alice', { t: 'treeFrom', ...g.at(), from: g.from('Shop') });
		g.pick('alice', 'rowice');
		g.table().roller = () => 4;
		const roll = { t: 'roll', text: '1d6+{Path}', from: g.thing('Ada').id };
		expect(g.send('alice', roll).bob).toMatch(/7$/);
		g.grow('gina', 'Vault');
		for (const p of ['gina', 'alice']) expect(() => g.send(p, roll)).toThrow('No field Path.');
	});
});

describe('a tree that is kept, copied or made another kind', () => {
	const kept = {
		value: 'rowice',
		parents: { rowfire: '', rowblast: 'rowfire', rowice: 'rowfire' }
	};

	it('is whole in a saved system, with its table found again', () => {
		const g = game();
		g.grow('gina', 'Shop');
		g.pick('gina', 'rowice');
		g.reopen();
		expect(g.field('gina')).toMatchObject({ ...kept, from: g.from('Shop') });
		expect(g.field('gina').nodes).toHaveLength(3);
	});

	it('is whole in a copy and in a file, each of which draws on its own copy of the table', () => {
		const g = game({ ada: [upgrades()] });
		g.grow('alice', 'Ada');
		g.pick('alice', 'rowice');
		const { id } = g.thing('Ada');
		const { reply } = g.table().handle('alice', { t: 'export', id });
		const file = JSON.parse((reply as { json: string }).json);
		expect(JSON.stringify(file)).not.toMatch(/nodes|loose/);
		g.send('gina', { t: 'copy', id });
		const pack = g.table().view('gina').room;
		g.send('gina', { t: 'addFile', to: pack, file });
		const all = g.table().view('gina').things;
		const others = all.filter((t) => t.kind === 'character' && t.id !== id && t.name !== 'Bo');
		expect(others).toHaveLength(2);
		for (const t of others) {
			const f = fieldOf(t, 'Path')!;
			expect(f).toMatchObject({ ...kept, from: `${t.id}!upgrades` });
			expect((f as ViewField).nodes).toHaveLength(3);
		}
	});

	it('is whole in the file of anyone who may read its table', () => {
		const g = game();
		g.grow('alice', 'Shop');
		g.pick('alice', 'rowice');
		const { reply } = g.table().handle('bob', { t: 'export', id: g.thing('Ada').id });
		const { thing } = JSON.parse((reply as { json: string }).json);
		expect(fieldOf(thing, 'Path')).toMatchObject({ ...kept, from: g.from('Shop') });
	});

	it('refuses a file whose tree is none', () => {
		const field = (parents: unknown) => ({ id: 'x', label: 'X', kind: 'tree', parents });
		for (const parents of [['a'], { a: 1 }, 'a'])
			expect(() => game({ ada: [field(parents)] })).toThrow(/tree/);
	});

	it('shows no row’s id as another kind, and leaves alone what someone typed', () => {
		const g = game();
		const kind = (to: string) => g.send('alice', { t: 'fieldKind', ...g.at(), kind: to });
		kind('text');
		g.send('alice', { t: 'field', ...g.at(), text: 'Hello' });
		kind('tree');
		expect(g.field('alice').value).toBe('');
		kind('text');
		expect(g.field('alice').value).toBe('Hello');
		kind('tree');
		g.grow('gina', 'Vault');
		g.pick('gina', 'rowstorm');
		kind('text');
		expect(g.field('alice').value).toBe('');
		expect(g.field('alice')).not.toHaveProperty('parents');
	});

	it('offers the rows of a hidden table to nobody by becoming a choice or a table', () => {
		const g = game();
		g.grow('gina', 'Vault');
		g.send('alice', { t: 'fieldKind', ...g.at(), kind: 'choice' });
		expect(g.field('alice')).toMatchObject({ kind: 'choice', options: [] });
		g.send('alice', { t: 'fieldKind', ...g.at(), kind: 'table' });
		expect(() => g.send('alice', { t: 'offers', ...g.at(), text: '' })).toThrow('any more');
	});

	it('nor by an undo of what it was before its table was set', () => {
		const g = game();
		g.send('alice', { t: 'fieldKind', ...g.at(), kind: 'choice' });
		g.send('alice', { t: 'fieldKind', ...g.at(), kind: 'tree' });
		g.grow('gina', 'Vault');
		expect(g.undo('alice')).toBe(false);
		expect(g.field('alice').kind).toBe('tree');
		g.grow('gina', 'Shop');
		expect(g.undo('alice')).toBe(true);
		expect(g.field('alice').kind).toBe('choice');
	});
});

describe('an agent’s draft', () => {
	it('sets a tree up, but picks nothing in it', () => {
		const g = game();
		const draft = (...list: object[]) => run(g.table(), 'alice', 'seed', list as ClientMessage[]);
		const { lines } = draft(
			{ t: 'treeFrom', ...g.at(), from: g.from('Shop') },
			{ t: 'hang', ...g.at(), row: 'rowfire', parent: '' }
		);
		expect(lines('gina').map((x) => read(x))).toEqual([
			'Ada: Path now draws on Shop: Upgrades',
			'Ada: Path: Fireseed is a root'
		]);
		expect(() => draft({ t: 'node', ...g.at(), row: 'rowfire' })).toThrow("can't hold that");
	});
});
