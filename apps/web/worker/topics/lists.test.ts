import { describe, expect, it } from 'vitest';
import { fieldOf } from '../fields';
import type { ClientMessage } from '../protocol';
import { read } from '../say';
import { writeSystem } from '../system';
import { readEntry, Table } from '../table';

const cells = (rows: string[][]) =>
	rows.map(([name, known = 'yes'], i) => ({ id: `r${i}`, cells: { name, known } }));
const weapons = (rows: string[][], showIf?: string) => ({
	...{ id: 'weapons', label: 'Weapons', kind: 'table', value: cells(rows) },
	columns: [
		{ id: 'name', name: 'Name', kind: 'text', ...(showIf && { showIf }) },
		{ id: 'known', name: 'Known', kind: 'text' }
	]
});
const arm = (more: object = {}) => ({
	id: 'arm',
	label: 'Arm',
	kind: 'choice',
	value: '',
	...more
});

/** Bo is Bob's and Ada is Alice's. The Shop is open to all, and the Vault is the GM's own. */
function game(bo: object[] = [arm({ choices: ['Fists'] })]) {
	const file = {
		format: 2,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'R',
			holds: [
				{ id: 'bo0000', kind: 'character', name: 'Bo', open: 'all', fields: bo },
				{ id: 'ada000', kind: 'character', name: 'Ada', open: 'all' },
				{
					id: 'shop00',
					kind: 'note',
					name: 'Shop',
					open: 'all',
					fields: [weapons([['Bow'], ['Axe, broken'], ['Bow']])]
				},
				{
					id: 'vault0',
					kind: 'note',
					name: 'Vault',
					seen: 'gm',
					fields: [weapons([['Sunblade'], ['Doomaxe', 'no']], '{GM}@known="yes"')]
				}
			]
		}
	};
	const start = (given: unknown) => {
		const t = Table.create(given, { id: 'gina', name: 'Gina' });
		for (const p of ['Alice', 'Bob']) t.join(p.toLowerCase(), p);
		t.settle();
		return t;
	};
	let table = start(file);
	const id = (name: string) => table.view('gina').things.find((t) => t.name === name)!.id;
	const at = (name: string, label: string) => ({
		id: id(name),
		field: fieldOf(
			table.view('gina').things.find((t) => t.name === name)!,
			label
		)!.id
	});
	const send = (as: string, m: object) => {
		try {
			const { log } = table.handle(as, m as ClientMessage);
			table.changes();
			table.settle();
			return Object.fromEntries(
				['gina', 'alice', 'bob'].map((p) => [p, (log && read(readEntry(log, p) ?? '')) || ''])
			);
		} catch (e) {
			table.rollback();
			throw e;
		}
	};
	send('gina', { t: 'owner', id: id('Bo'), owner: 'bob' });
	send('gina', { t: 'owner', id: id('Ada'), owner: 'alice' });
	return {
		...{ id, at, send },
		view: (as: string) => JSON.stringify(table.view(as)),
		field: (as: string, name: string, label: string) =>
			fieldOf(
				table.view(as).things.find((t) => t.name === name)!,
				label
			)!,
		draw: (as: string, name: string, from: string) =>
			send(as, { t: 'drawFrom', ...at(name, 'Arm'), from: from && `${id(from)}!weapons` }),
		reopen: () => (table = start(JSON.parse(JSON.stringify(writeSystem(table.tree, 'DiceBot')))))
	};
}

describe('a choice that offers a table’s rows', () => {
	it('offers each name once and whole, and follows the table', () => {
		const g = game();
		g.draw('bob', 'Bo', 'Shop');
		const offers = (as: string) => g.field(as, 'Bo', 'Arm').options;
		expect(offers('bob')).toEqual(['Bow', 'Axe, broken']);
		expect(offers('gina')).toEqual(['Bow', 'Axe, broken']);
		expect(offers('alice'), 'who can’t pick in it').toBeUndefined();
		g.send('gina', { t: 'addRow', ...g.at('Shop', 'Weapons'), text: 'Club' });
		expect(offers('bob')).toEqual(['Bow', 'Axe, broken', 'Club']);
		g.draw('bob', 'Bo', '');
		expect(offers('bob'), 'its own lines were kept').toEqual(['Fists']);
	});

	it('offers what its setter may read, and says no more of where it is from', () => {
		const g = game();
		const before = g.view('bob');
		g.draw('gina', 'Bo', 'Vault');
		const f = g.field('bob', 'Bo', 'Arm');
		expect(f.options, 'not the one its condition hides').toEqual(['Sunblade']);
		expect(f.from).toBe('#REF!');
		for (const secret of ['Vault', 'Doomaxe', g.id('Vault')])
			expect(g.view('bob')).not.toContain(secret);
		expect(g.view('alice')).not.toContain('Sunblade');
		// Nobody but those who may change it hears that it changed.
		g.draw('gina', 'Bo', '');
		expect(g.view('bob')).toBe(before);
		// Bob isn't told of which table, since he may not read it.
		expect(g.draw('gina', 'Bo', 'Vault')).toEqual({
			gina: 'Bo: Arm now draws on Vault: Weapons',
			alice: '',
			bob: 'Bo: Arm changed'
		});
	});

	it('says which table it draws on to whoever may change it and read that', () => {
		const g = game();
		const says = (line: string) => ({ gina: line, alice: '', bob: line });
		expect(g.draw('bob', 'Bo', 'Shop')).toEqual(says('Bo: Arm now draws on Shop: Weapons'));
		expect(g.draw('bob', 'Bo', '')).toEqual(says('Bo: Arm draws on no table any more'));
	});

	it('refuses a table its setter may not read as one that isn’t there', () => {
		const g = game();
		const why = (from: string) => {
			try {
				g.send('bob', { t: 'drawFrom', ...g.at('Bo', 'Arm'), from });
			} catch (e) {
				return (e as Error).message;
			}
		};
		const gone = why('nothing000!weapons');
		expect(gone).toBeTruthy();
		expect(why(`${g.id('Vault')}!weapons`)).toBe(gone);
		expect(why(`{GM}${g.id('Vault')}!weapons`), 'signed as the GM').toBe(gone);
		expect(why(`${g.id('Shop')}!text`), 'no table').toBe(gone);
		expect(() => g.send('alice', { t: 'drawFrom', ...g.at('Bo', 'Arm'), from: '' })).toThrow(
			"isn't yours"
		);
	});

	it('offers nothing once its setter may no longer read the table', () => {
		const g = game();
		g.draw('bob', 'Bo', 'Shop');
		g.send('gina', { t: 'open', id: g.id('Shop'), who: [] });
		expect(g.field('bob', 'Bo', 'Arm').options).toEqual([]);
	});

	it('goes with a copy and a file, to the table that goes with it', () => {
		const g = game([arm({ from: '{GM}bo0000!weapons' }), weapons([['Knife']])]);
		g.send('gina', { t: 'copy', id: g.id('Bo') });
		const [own, copy] = JSON.parse(g.view('gina')).things.filter(
			(t: { name: string }) => t.name === 'Bo'
		);
		const from = (t: { fields: { from?: string }[] }) => t.fields.find((f) => f.from)!.from;
		expect(from(own)).toBe(`${own.id}!weapons`);
		expect(from(copy)).toBe(`${copy.id}!weapons`);
		g.reopen();
		expect(g.field('gina', 'Bo', 'Arm').options).toEqual(['Knife']);
	});

	it('drops a source in a file that is none', () => {
		for (const from of [5, {}, 'Weapons', ['x!y']]) {
			const f = game([arm({ from, choices: ['Fists'] })]).field('bob', 'Bo', 'Arm');
			expect(f.options, JSON.stringify(from)).toEqual(['Fists']);
		}
	});
});

describe('a field with marks in its name', () => {
	const hp = (more: object = {}) => ({
		id: 'hp',
		label: '**HP**',
		kind: 'number',
		value: 9,
		...more
	});

	it('is called by its name alone in what is said of it', () => {
		const g = game([hp(), { ...weapons([['Bow']]), label: '*Arms*' }]);
		const on = g.at('Bo', '**HP**');
		expect(g.send('bob', { t: 'field', ...on, text: '-3' }).alice).toBe('Bo: HP 9 → 6');
		expect(() => g.send('bob', { t: 'field', ...on, text: 'x' })).toThrow('HP is a number');
		expect(g.send('bob', { t: 'addRow', ...g.at('Bo', '*Arms*'), text: 'Axe' }).alice).toMatch(
			/Arms/
		);
		expect(g.send('bob', { t: 'renameField', ...on, text: '`Life`' }).alice).toBe(
			'Bo: HP is now Life'
		);
		const said = g.send('bob', { t: 'removeField', ...on });
		expect(said.alice).toBe('Bo has no Life any more');
		expect(g.send('bob', { t: 'addField', id: g.id('Bo'), label: '__', text: '1' }).alice).toBe(
			'Bo: __ 1'
		);
	});

	it('is told of to those shown it, whatever else has its name', () => {
		const g = game([
			hp({ showIf: '{GM}1=2' }),
			{ id: 'open', label: 'HP', kind: 'number', value: 1 }
		]);
		const said = g.send('gina', { t: 'field', ...g.at('Bo', '**HP**'), text: '4' });
		expect(said).toEqual({ gina: 'Bo: HP 9 → 4', alice: '', bob: 'Bo: HP 9 → 4' });
		const turned = g.send('gina', { t: 'fieldKind', ...g.at('Bo', '**HP**'), kind: 'text' });
		expect(turned.bob).toMatch(/^Bo: HP changes from/);
		expect(turned.alice).toBe('');
	});
});
