import { describe, expect, it } from 'vitest';
import { fieldOf } from '../fields';
import type { ClientMessage, ViewColumn, ViewRow } from '../protocol';
import { read } from '../say';
import { readSystem, writeSystem } from '../system';
import { readEntry, Table } from '../table';
import type { Step } from '../tree';

/** Gina's room: Ada is Alice's and Bo is Bob's, each open to all, and the Store is Gina's own. */
function game() {
	const room = {
		kind: 'room',
		name: 'R',
		holds: [
			{ kind: 'character', name: 'Ada', open: 'all', fields: { Might: 3 } },
			{ kind: 'character', name: 'Bo', open: 'all', fields: { Might: 4 } },
			{ kind: 'note', name: 'Store', seen: 'gm', fields: { Secret: 77000 } }
		]
	};
	let table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	const thing = (name: string, as = 'gina') => table.view(as).things.find((t) => t.name === name)!;
	const steps: Record<string, Step> = {};
	let heard: Record<string, string> = {};
	let reply: unknown;
	const keep = () => {
		const { step } = table.changes();
		table.settle();
		return JSON.parse(JSON.stringify(step)) as Step;
	};
	const send = (as: string, m: object) => {
		try {
			const { log, reply: said } = table.handle(as, m as ClientMessage);
			reply = said;
			heard = Object.fromEntries(
				['gina', 'alice', 'bob'].map((p) => [p, (log && read(readEntry(log, p) ?? '')) || ''])
			);
			steps[as] = keep();
		} catch (e) {
			table.rollback();
			throw e;
		}
	};
	const at = (name: string, label: string) => ({
		id: thing(name).id,
		field: fieldOf(thing(name), label)!.id
	});
	const field = (name: string, label: string, as = 'gina') => {
		const f = fieldOf(thing(name, as), label);
		return f as unknown as { columns: ViewColumn[]; value: ViewRow[]; from?: string };
	};
	const col = (name: string, label: string, column: string) =>
		field(name, label).columns.find((c) => c.name === column)!.id;
	send('gina', { t: 'owner', id: thing('Ada').id, owner: 'alice' });
	send('gina', { t: 'owner', id: thing('Bo').id, owner: 'bob' });
	return {
		thing,
		send,
		at,
		field,
		col,
		heard: () => heard,
		reply: () => reply as { offers: { rows: { row: string; name: string }[]; more: number } },
		all: (as: string) => JSON.stringify(table.view(as)),
		undo(as: string, again = false) {
			const did = table.takeBack(as, steps[as], again);
			keep();
			return did;
		},
		/** A table of these columns, `{ Name: 'text', … }`, and rows of cells typed in. */
		make(as: string, name: string, label: string, kinds: object, rows: string[][] = []) {
			send(as, { t: 'addField', id: thing(name).id, label, text: '', kind: 'table' });
			for (const [column, kind] of Object.entries(kinds))
				if (column !== 'Name') send(as, { t: 'addColumn', ...at(name, label), name: column, kind });
			for (const [first, ...rest] of rows) {
				send(as, { t: 'addRow', ...at(name, label), text: first });
				const { columns, value } = field(name, label);
				rest.forEach((text, i) => {
					const cell = { row: value.at(-1)!.id, column: columns[i + 1].id };
					if (text) send(as, { t: 'cell', ...at(name, label), ...cell, text });
				});
			}
		},
		cell(as: string, name: string, label: string, row: number, column: string, text: string) {
			const r = field(name, label).value[row].id;
			const c = col(name, label, column);
			send(as, { t: 'cell', ...at(name, label), row: r, column: c, text });
		},
		/** The cells as this person is sent them, by their columns' names. */
		cells(as: string, name: string, label: string) {
			const f = field(name, label, as);
			return f.value.map((r) =>
				Object.fromEntries(
					f.columns.filter((c) => c.id in r.cells).map((c) => [c.name, r.cells[c.id]])
				)
			);
		},
		reopen() {
			const file = JSON.parse(JSON.stringify(writeSystem(table.tree, table.about.dice)));
			table = Table.create(file, { id: 'gina', name: 'Gina' });
			for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
			return file;
		}
	};
}

const WEAPONS = { Name: 'text', Damage: 'number', Price: 'number' };

/** The GM's Weapons, which Bo's Kit and Ada's Kit may add from. */
function armed() {
	const g = game();
	g.make('gina', 'Store', 'Weapons', WEAPONS, [
		['Longbow', '8', '75100'],
		['Dagger', '4', '75200']
	]);
	const { id, field } = g.at('Store', 'Weapons');
	const take = (as: string, name: string, row = 0) =>
		g.send(as, {
			t: 'takeRow',
			...g.at(name, 'Kit'),
			row: g.field('Store', 'Weapons').value[row].id
		});
	for (const [as, name] of [
		['alice', 'Ada'],
		['bob', 'Bo']
	]) {
		g.make(as, name, 'Kit', { Name: 'text', Damage: 'number', Note: 'text' });
		g.send('gina', { t: 'drawFrom', ...g.at(name, 'Kit'), from: `${id}!${field}` });
	}
	return { ...g, source: `${id}!${field}`, take };
}

describe('rows', () => {
	it('are added, typed into, moved and removed, each a line that names the row', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text', Damage: 'number' }, [['Rope'], ['Lamp', '3']]);
		expect(g.heard()).toMatchObject({
			bob: 'Bo: Kit: Lamp: Damage 0 → 3',
			alice: 'Bo: Kit: Lamp: Damage 0 → 3'
		});
		g.cell('bob', 'Bo', 'Kit', 1, 'Damage', '+2');
		expect(g.cells('alice', 'Bo', 'Kit')).toEqual([{ Name: 'Rope' }, { Name: 'Lamp', Damage: 5 }]);
		g.cell('bob', 'Bo', 'Kit', 0, 'Name', 'Hemp');
		expect(g.heard().alice).toBe('Bo: Kit: Rope is now Hemp');
		const row = g.field('Bo', 'Kit').value[1].id;
		g.send('bob', { t: 'moveRow', ...g.at('Bo', 'Kit'), row, to: 0 });
		expect(g.cells('alice', 'Bo', 'Kit').map((r) => r.Name)).toEqual(['Lamp', 'Hemp']);
		expect(g.heard().alice).toBe('Bo: Lamp moved in Kit');
		g.send('bob', { t: 'removeRow', ...g.at('Bo', 'Kit'), row });
		expect(g.heard().alice).toBe('Bo: Lamp removed from Kit');
		expect(g.undo('bob')).toBe(true);
		expect(g.cells('alice', 'Bo', 'Kit').map((r) => r.Name)).toEqual(['Lamp', 'Hemp']);
	});

	it('are named in the first column that is no button', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text', Item: 'text' });
		const first = { ...g.at('Bo', 'Kit'), column: g.col('Bo', 'Kit', 'Name') };
		g.send('bob', { t: 'columnKind', ...first, kind: 'button' });
		g.send('bob', { t: 'addRow', ...g.at('Bo', 'Kit'), text: 'Rope' });
		expect(g.cells('alice', 'Bo', 'Kit')).toEqual([{ Item: 'Rope' }]);
		expect(g.heard().alice).toBe('Bo: Rope added to Kit');
	});

	it('take a name in the kind of its column, as a cell does', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text' });
		const at = g.at('Bo', 'Kit');
		g.send('bob', { t: 'columnKind', ...at, column: g.col('Bo', 'Kit', 'Name'), kind: 'number' });
		const add = (text: string) => g.send('bob', { t: 'addRow', ...at, text });
		expect(() => add('7/10')).toThrow('Name is a number: type 7, or -7.');
		add('7');
		expect(g.cells('alice', 'Bo', 'Kit')).toEqual([{ Name: 7 }]);
	});

	it('refuse what is written by hand', () => {
		const g = armed();
		g.take('bob', 'Bo');
		const at = g.at('Bo', 'Kit');
		const [row, column] = [g.field('Bo', 'Kit').value[0].id, g.col('Bo', 'Kit', 'Note')];
		const refused: [string, object, string][] = [
			['bob', { t: 'cell', ...at, row: 'nope', column, text: 'x' }, 'That is gone.'],
			['bob', { t: 'cell', ...at, row, column: 'nope', text: 'x' }, 'That is gone.'],
			['bob', { t: 'cell', ...at, row, column, text: 'x'.repeat(30_000) }, 'A text holds at most'],
			['bob', { t: 'cell', ...at, row, column, text: { a: 1 } }, 'That is not text.'],
			['bob', { t: 'moveRow', ...at, row, to: -1 }, 'There is no such place.'],
			['bob', { t: 'moveColumn', ...at, column, to: -3 }, 'There is no such place.'],
			['bob', { t: 'cardPlace', ...at, column, box: { x: -5, y: 0 } }, 'There is no such place.'],
			['bob', { t: 'takeRow', ...at, row: 'nope' }, 'That is gone.'],
			['bob', { t: 'drawFrom', ...at, from: g.source }, 'That is gone.'],
			['bob', { t: 'drawFrom', ...at, from: `{GM}${g.source}` }, 'That is gone.'],
			['bob', { t: 'drawFrom', ...at, from: 'nope!nope' }, 'That is gone.'],
			['bob', { t: 'addColumn', ...at, name: 'Go', kind: 'clock' }, 'There is no such kind'],
			['alice', { t: 'addRow', ...at, text: 'Mine' }, "Bo isn't yours to change."],
			['alice', { t: 'cell', ...at, row, column, text: 'x' }, "Bo isn't yours to change."],
			['bob', { t: 'addRow', ...g.at('Store', 'Weapons'), text: 'x' }, 'That is gone.']
		];
		for (const [as, m, why] of refused) expect(() => g.send(as, m), JSON.stringify(m)).toThrow(why);
	});

	it('stop at a most', () => {
		const g = game();
		const names = Array.from({ length: 1001 }, (_, i) => `r${i}`).join();
		g.send('bob', {
			t: 'addField',
			id: g.thing('Bo').id,
			label: 'Kit',
			text: names,
			kind: 'table'
		});
		expect(g.field('Bo', 'Kit').value).toHaveLength(1000);
		expect(() => g.send('bob', { t: 'addRow', ...g.at('Bo', 'Kit'), text: 'x' })).toThrow(
			'at most 1000'
		);
	});
});

describe('rows filled at once', () => {
	const KINDS = { Name: 'text', HP: 'number', Boxes: 'track', Tags: 'tags', Life: 'resource' };
	/** What to send for Bo's Kit, by the names of its rows and columns; '' is a new row. */
	const fill = (g: ReturnType<typeof game>, rows: [string, Record<string, string>][]) => ({
		t: 'fillRows',
		...g.at('Bo', 'Kit'),
		rows: rows.map(([row, cells]) => ({
			...(row && {
				row: g.field('Bo', 'Kit').value.find((r) => Object.values(r.cells).some((x) => x === row))!
					.id
			}),
			cells: Object.fromEntries(
				Object.entries(cells).map(([c, text]) => [g.col('Bo', 'Kit', c), text])
			)
		}))
	});

	it('come out as each typed by hand, new and changed together, and go in one undo', () => {
		const rows = [
			['Rope', '3', '2/6', 'long, wet', '4/9'],
			['Lamp', '-2', '3', '', '+1'],
			['', '', '', 'a, a', '7']
		];
		const typed = [['Goblin', '7', '1', 'green', '5/5'], ...rows];
		const byHand = game();
		byHand.make('bob', 'Bo', 'Kit', KINDS, typed);
		byHand.cell('bob', 'Bo', 'Kit', 0, 'HP', '+2');
		byHand.cell('bob', 'Bo', 'Kit', 0, 'Tags', '');

		const g = game();
		g.make('bob', 'Bo', 'Kit', KINDS, typed.slice(0, 1));
		const was = g.all('gina');
		const named = (r: string[]) =>
			Object.fromEntries(Object.keys(KINDS).flatMap((c, i) => (r[i] ? [[c, r[i]]] : [])));
		g.send(
			'bob',
			fill(g, [
				['Goblin', { HP: '+2', Tags: '' }],
				...rows.map((r): [string, Record<string, string>] => ['', named(r)])
			])
		);
		expect(g.cells('alice', 'Bo', 'Kit')).toEqual(byHand.cells('alice', 'Bo', 'Kit'));
		expect(g.cells('alice', 'Bo', 'Kit')).toHaveLength(4);
		const line = 'Bo: 3 rows added to Kit; Goblin changed in Kit';
		expect(g.heard()).toEqual({ gina: line, alice: line, bob: line });
		expect(g.undo('bob')).toBe(true);
		expect(g.all('gina')).toBe(was);
		expect(g.undo('bob', true)).toBe(true);
		expect(g.cells('alice', 'Bo', 'Kit')).toEqual(byHand.cells('alice', 'Bo', 'Kit'));
	});

	it('change nothing and say nothing when all is as it was', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', KINDS, [['Goblin', '7', '1', 'green', '5/5']]);
		g.send('bob', fill(g, [['Goblin', { Name: 'Goblin', HP: '7', Life: '5/5' }]]));
		expect(Object.values(g.heard()).join('')).toBe('');
		g.send('bob', fill(g, []));
		expect(Object.values(g.heard()).join('')).toBe('');
	});

	it('are all refused for one bad cell, which is named by its row and column', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { ...KINDS, Sum: 'formula', Go: 'button' }, [['Goblin', '7']]);
		const was = g.all('gina');
		const refused: [[string, Record<string, string>], string][] = [
			[['', { Name: 'Imp', HP: 'ten' }], 'Imp, HP: HP is a number: type 7, -7 or 7/10.'],
			[['', { HP: 'ten' }], 'row 3, HP: HP is a number: type 7, -7 or 7/10.'],
			[['Goblin', { HP: '7/9' }], 'Goblin, HP: HP is a number: type 7, or -7.'],
			[['Goblin', { Sum: '7' }], "Goblin, Sum: Sum can't be typed into."],
			[['', { Name: 'Imp', Go: 'x' }], "Imp, Go: Go can't be typed into."],
			[
				['', { Name: 'Imp', Tags: 'x'.repeat(30_000) }],
				'Imp, Tags: A text holds at most 20000 letters.'
			]
		];
		for (const [bad, why] of refused) {
			const rows = fill(g, [['', { Name: 'Rope' }], ['Goblin', { HP: '1' }], bad]);
			expect(() => g.send('bob', rows)).toThrow(why);
			expect(g.all('gina'), why).toBe(was);
		}
	});

	it('refuse what is written by hand, and a table that is not theirs', () => {
		const g = armed();
		const at = g.at('Bo', 'Kit');
		const name = g.col('Bo', 'Kit', 'Name');
		const was = g.all('gina');
		const one = [{ cells: { [name]: 'x' } }];
		const refused: [string, object, string][] = [
			['bob', { ...at, rows: 'x' }, 'That is gone.'],
			['bob', { ...at, rows: [null] }, 'That is gone.'],
			['bob', { ...at, rows: [{}] }, 'That is gone.'],
			['bob', { ...at, rows: [{ row: 'nope', cells: {} }] }, 'That is gone.'],
			['bob', { ...at, rows: [{ row: null, cells: {} }] }, 'That is gone.'],
			['bob', { ...at, rows: [{ cells: { nope: 'x' } }] }, 'That is gone.'],
			['bob', { ...at, rows: [{ cells: { [name]: { a: 1 } } }] }, 'row 1, Name: That is not text.'],
			['alice', { ...at, rows: one }, "Bo isn't yours to change."],
			['bob', { ...g.at('Bo', 'Might'), rows: one }, 'Might is of another kind now: Number.'],
			['bob', { ...g.at('Store', 'Weapons'), rows: one }, 'That is gone.']
		];
		for (const [as, m, why] of refused)
			expect(() => g.send(as, { t: 'fillRows', ...m }), JSON.stringify(m)).toThrow(why);
		expect(g.all('gina')).toBe(was);
	});

	it('stop at a most, counted with the rows that are there', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', KINDS, [['Goblin', '7']]);
		const more = (n: number) =>
			fill(g, [
				['Goblin', { HP: '8' }],
				...Array.from({ length: n }, (_, i): [string, Record<string, string>] => [
					'',
					{ Name: `r${i}` }
				])
			]);
		expect(() => g.send('bob', more(1000))).toThrow('A table holds at most 1000 rows.');
		g.send('bob', more(999));
		expect(g.cells('bob', 'Bo', 'Kit')).toHaveLength(1000);
	});

	it('are refused when they are too much to be taken back', () => {
		const g = game();
		const columns = Array.from({ length: 29 }, (_, i) => `C${i}`);
		g.make('bob', 'Bo', 'Kit', {
			Name: 'text',
			...Object.fromEntries(columns.map((c) => [c, 'text']))
		});
		const { columns: all } = g.field('Bo', 'Kit');
		const cells = (text: string) => Object.fromEntries(all.map((c) => [c.id, text]));
		const at = { t: 'fillRows', ...g.at('Bo', 'Kit') };
		g.send('bob', { ...at, rows: Array.from({ length: 1000 }, () => ({ cells: cells('a') })) });
		const was = g.all('gina');
		const ids = g.field('Bo', 'Kit').value.map((r) => r.id);
		expect(() =>
			g.send('bob', { ...at, rows: ids.map((row) => ({ row, cells: cells('b') })) })
		).toThrow('That is too much to change at once. Do it in parts.');
		expect(g.all('gina')).toBe(was);
	});

	it('tell nobody of a table, a row’s cell or a count that they are not shown', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text', HP: 'number', Plan: 'text' }, [
			['Goblin', '7'],
			['Imp', '2'],
			['Hag', '9']
		]);
		const plan = { ...g.at('Bo', 'Kit'), column: g.col('Bo', 'Kit', 'Plan') };
		g.send('bob', { t: 'columnFormula', ...plan, part: 'showIf', text: '1 = 2' });
		g.send(
			'bob',
			fill(g, [
				['Goblin', { HP: '8', Plan: 'run' }],
				['Imp', { Plan: 'hide' }],
				['Hag', { Plan: 'trick' }]
			])
		);
		expect(g.heard()).toEqual({
			gina: 'Bo: 3 rows changed in Kit',
			bob: 'Bo: 3 rows changed in Kit',
			alice: 'Bo: Goblin changed in Kit'
		});
		g.send('bob', fill(g, [['Imp', { Plan: 'flee' }]]));
		expect(g.heard().alice).toBe('');
		expect(g.heard().bob).toBe('Bo: Imp changed in Kit');
		expect(g.all('alice')).not.toMatch(/run|hide|trick|flee|Plan/);

		g.make('gina', 'Store', 'Foes', { Name: 'text' });
		const { id, field } = g.at('Store', 'Foes');
		const [name] = g.field('Store', 'Foes').columns;
		const seen = g.all('bob');
		const rows = ['Lich', 'Wyrm'].map((x) => ({ cells: { [name.id]: x } }));
		g.send('gina', { t: 'fillRows', id, field, rows });
		expect(g.heard()).toEqual({ gina: 'Store: 2 rows added to Foes', alice: '', bob: '' });
		expect(g.all('bob')).toBe(seen);
	});

	it('leave a followed cell to its source, and take a choice as typed', () => {
		const g = armed();
		g.take('bob', 'Bo');
		expect(() => g.send('bob', fill(g, [['Longbow', { Damage: '9' }]]))).toThrow(
			'Longbow, Damage: Damage follows the row it was taken from. Stop following it first.'
		);
		g.send('bob', fill(g, [['Longbow', { Note: 'mine' }]]));
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Longbow', Damage: 8, Note: 'mine' }]);
		expect(g.field('Bo', 'Kit').value[0].follows).toHaveLength(2);

		// Typed over, a choice is nobody's row any more, and its other cells can be typed into.
		const hand = armed();
		for (const x of [g, hand]) {
			x.send('bob', { t: 'addColumn', ...x.at('Bo', 'Kit'), name: 'Pick', kind: 'choice' });
			const column = x.col('Bo', 'Kit', 'Pick');
			x.send('gina', { t: 'drawFrom', ...x.at('Bo', 'Kit'), column, from: x.source });
			if (x === hand) x.send('bob', { t: 'addRow', ...x.at('Bo', 'Kit'), text: '' });
			const row = x.field('Bo', 'Kit').value[0].id;
			const take = x.field('Store', 'Weapons').value[1].id;
			x.send('bob', { t: 'pickRow', ...x.at('Bo', 'Kit'), row, column, take });
		}
		g.send('bob', fill(g, [['Dagger', { Pick: 'Club', Damage: '3', Note: 'own' }]]));
		for (const [c, text] of [
			['Pick', 'Club'],
			['Damage', '3'],
			['Note', 'own']
		])
			hand.cell('bob', 'Bo', 'Kit', 0, c, text);
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual(hand.cells('bob', 'Bo', 'Kit'));
		expect(g.field('Bo', 'Kit').value[0].follows).toBeUndefined();
	});

	it('are what rows elsewhere follow, and what formulas read', () => {
		const g = armed();
		g.take('bob', 'Bo');
		g.make('gina', 'Store', 'All', { Name: 'text', Sum: 'formula' }, [['x']]);
		const sum = { ...g.at('Store', 'All'), column: g.col('Store', 'All', 'Sum') };
		g.send('gina', {
			t: 'columnFormula',
			...sum,
			part: 'formula',
			text: '=SUM(Weapons[Damage])'
		});
		const [bow] = g.field('Store', 'Weapons').value;
		const damage = g.col('Store', 'Weapons', 'Damage');
		const rows = [{ row: bow.id, cells: { [damage]: '10' } }, { cells: { [damage]: '5' } }];
		g.send('gina', { t: 'fillRows', ...g.at('Store', 'Weapons'), rows });
		expect(g.cells('bob', 'Bo', 'Kit')[0]).toMatchObject({ Name: 'Longbow', Damage: 10 });
		expect(g.cells('gina', 'Store', 'All')).toEqual([{ Name: 'x', Sum: '19' }]);
	});

	it('keep a cell’s words whatever a file called its column', () => {
		const columns = [
			{ id: 'name', name: 'Name', kind: 'text' },
			{ id: 'formula', name: 'Formula', kind: 'text' }
		];
		const kit = { label: 'Kit', kind: 'table', columns, value: [] };
		const room = { kind: 'room', name: 'R', holds: [{ kind: 'note', name: 'N', fields: [kit] }] };
		const table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
		const { id, fields } = table.tree.all().find((t) => t.name === 'N')!;
		const rows = [{ cells: { name: 'Oil', formula: 'fat + ash' } }];
		table.handle('gina', { t: 'fillRows', id, field: fields[0].id, rows });
		const [row] = table.tree.get(id).fields[0].value as unknown as ViewRow[];
		expect(row.cells).toEqual({ name: 'Oil', formula: 'fat + ash' });
	});
});

describe('columns', () => {
	it('keep what a new kind can read of their cells', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text', Uses: 'text' }, [
			['Rope', '3'],
			['Lamp', 'many'],
			['Oil']
		]);
		const to = (kind: string) =>
			g.send('bob', {
				t: 'columnKind',
				...g.at('Bo', 'Kit'),
				column: g.col('Bo', 'Kit', 'Uses'),
				kind
			});
		to('number');
		expect(g.cells('alice', 'Bo', 'Kit').map((r) => r.Uses)).toEqual([3, undefined, undefined]);
		to('text');
		expect(g.cells('alice', 'Bo', 'Kit').map((r) => r.Uses)).toEqual(['3', 'many', undefined]);
		to('resource');
		expect(g.cells('alice', 'Bo', 'Kit')[2].Uses).toEqual({ cur: 10, max: 10 });
	});

	it('are renamed, moved and removed with their cells, each taken back in one step', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text', Damage: 'number' }, [['Bow', '8']]);
		const at = () => ({ ...g.at('Bo', 'Kit'), column: g.field('Bo', 'Kit').columns[1].id });
		const names = () =>
			g
				.field('Bo', 'Kit', 'alice')
				.columns.map((c) => c.name)
				.join();
		g.send('bob', { t: 'renameColumn', ...at(), text: 'Harm' });
		expect(g.heard().alice).toBe('Bo: Kit: Damage is now Harm');
		expect(() => g.send('bob', { t: 'renameColumn', ...at(), text: 'name' })).toThrow('already');
		g.send('bob', { t: 'moveColumn', ...at(), to: 0 });
		expect(names()).toBe('Harm,Name');
		g.undo('bob');
		expect(names()).toBe('Name,Harm');
		g.send('bob', { t: 'removeColumn', ...at() });
		expect(g.all('alice')).not.toContain('Harm');
		g.undo('bob');
		expect(g.cells('alice', 'Bo', 'Kit')).toEqual([{ Name: 'Bow', Harm: 8 }]);
	});

	it('work a formula out in each row, by the rights of whoever wrote it', () => {
		const g = game();
		g.make(
			'gina',
			'Bo',
			'Kit',
			{ Name: 'text', Damage: 'number', Total: 'formula', Peek: 'formula' },
			[
				['Bow', '8'],
				['Axe', '5']
			]
		);
		const write = (as: string, column: string, text: string) =>
			g.send(as, {
				t: 'columnFormula',
				...g.at('Bo', 'Kit'),
				column: g.col('Bo', 'Kit', column),
				part: 'formula',
				text
			});
		write('bob', 'Total', '[Damage]+Might');
		expect(g.cells('alice', 'Bo', 'Kit').map((r) => r.Total)).toEqual(['12', '9']);
		// Named by hand, a thing he may not see is as one that isn't there.
		const { id, field } = g.at('Store', 'Secret');
		write('bob', 'Peek', `Damage + @{${id}!${field}}`);
		expect(g.cells('bob', 'Bo', 'Kit').map((r) => r.Peek)).toEqual(['#REF!', '#REF!']);
		expect(g.all('bob')).not.toMatch(/77000|77008|77005/);
		write('gina', 'Peek', 'Store!Secret + Damage');
		expect(g.cells('alice', 'Bo', 'Kit').map((r) => r.Peek)).toEqual(['77008', '77005']);
		expect(g.all('bob')).not.toContain(id);
	});

	it('name no row by a name that is kept back', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text', Damage: 'number' }, [['Ring', '1']]);
		const column = g.col('Bo', 'Kit', 'Name');
		const at = { ...g.at('Bo', 'Kit'), column, part: 'showIf', text: 'Damage>5' };
		g.send('bob', { t: 'columnFormula', ...at });
		g.cell('bob', 'Bo', 'Kit', 0, 'Damage', '2');
		expect(g.heard()).toMatchObject({
			alice: 'Bo: Kit: a row: Damage 1 → 2',
			bob: 'Bo: Kit: Ring: Damage 1 → 2'
		});
	});

	it('hide a cell by a condition, row by row, with no trace of it', () => {
		const g = game();
		g.make('bob', 'Bo', 'Kit', { Name: 'text', Known: 'text', Curse: 'text' }, [
			['Ring', 'yes', 'cold'],
			['Cup', 'no', 'thirst']
		]);
		const when = (text: string) =>
			g.send('bob', {
				t: 'columnFormula',
				...g.at('Bo', 'Kit'),
				column: g.col('Bo', 'Kit', 'Curse'),
				part: 'showIf',
				text
			});
		when('Known="yes"');
		expect(g.heard().alice).toBe('');
		expect(g.cells('alice', 'Bo', 'Kit')).toEqual([
			{ Name: 'Ring', Known: 'yes', Curse: 'cold' },
			{ Name: 'Cup', Known: 'no' }
		]);
		expect(g.field('Bo', 'Kit', 'alice').value[1]).not.toHaveProperty('off');
		expect(g.field('Bo', 'Kit', 'bob').value[1].off).toHaveLength(1);
		g.cell('bob', 'Bo', 'Kit', 1, 'Curse', 'dust');
		expect(g.heard()).toMatchObject({ alice: '', bob: 'Bo: Kit: Cup: Curse changed' });
		// What reads it from elsewhere is told no more than its reader.
		g.send('alice', {
			t: 'addField',
			id: g.thing('Ada').id,
			label: 'Spy',
			text: '',
			kind: 'formula'
		});
		const spy = {
			...g.at('Ada', 'Spy'),
			part: 'formula',
			text: 'TEXTJOIN(",",TRUE,Bo!Kit[Curse])'
		};
		g.send('alice', { t: 'formula', ...spy });
		expect(fieldOf(g.thing('Ada', 'alice'), 'Spy')!.value).toBe('#REF!');
		g.cell('bob', 'Bo', 'Kit', 0, 'Known', 'no');
		expect(g.all('alice')).not.toMatch(/Curse|cold|dust/);
		when('Known+1');
		expect(g.field('Bo', 'Kit', 'bob').columns[2].offWhy).toContain('wrong kind of thing');
		expect(g.all('alice')).not.toMatch(/Curse|offWhy/);
	});
});

describe('a row taken from another table', () => {
	it('follows it on every sheet, until someone stops that', () => {
		const g = armed();
		g.take('alice', 'Ada');
		g.take('bob', 'Bo');
		expect(g.heard().alice).toBe('Bo: Longbow added to Kit');
		g.cell('bob', 'Bo', 'Kit', 0, 'Note', 'mine');
		expect(() => g.cell('bob', 'Bo', 'Kit', 0, 'Damage', '99')).toThrow('Stop following');
		g.cell('gina', 'Store', 'Weapons', 0, 'Damage', '9');
		expect(g.heard()).toMatchObject({ alice: '', bob: '' });
		expect(g.cells('bob', 'Ada', 'Kit')).toEqual([{ Name: 'Longbow', Damage: 9 }]);
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Longbow', Damage: 9, Note: 'mine' }]);
		expect(g.undo('gina')).toBe(true);
		expect(g.cells('bob', 'Bo', 'Kit')[0].Damage).toBe(8);

		const row = g.field('Bo', 'Kit').value[0].id;
		g.send('bob', { t: 'unfollow', ...g.at('Bo', 'Kit'), row });
		g.cell('gina', 'Store', 'Weapons', 0, 'Damage', '10');
		expect(g.cells('bob', 'Bo', 'Kit')[0].Damage).toBe(8);
		expect(g.cells('bob', 'Ada', 'Kit')[0].Damage).toBe(10);
		expect(g.field('Bo', 'Kit', 'bob').value[0]).not.toHaveProperty('follows');
	});

	it('is taken back though its source has changed since', () => {
		const g = armed();
		g.take('bob', 'Bo');
		g.cell('gina', 'Store', 'Weapons', 0, 'Damage', '9');
		expect(g.undo('bob')).toBe(true);
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([]);
	});

	it('keeps its cells when its source goes, and follows again when that comes back', () => {
		const g = armed();
		g.take('bob', 'Bo');
		const { id, field } = g.at('Store', 'Weapons');
		g.send('gina', { t: 'removeField', id, field });
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Longbow', Damage: 8 }]);
		expect(g.field('Bo', 'Kit', 'bob').value[0]).not.toHaveProperty('follows');
		g.undo('gina');
		g.cell('gina', 'Store', 'Weapons', 0, 'Damage', '12');
		expect(g.cells('bob', 'Bo', 'Kit')[0].Damage).toBe(12);
	});

	it('tells no more of its source than the names it offers and the columns both have', () => {
		const g = armed();
		g.send('bob', { t: 'offers', ...g.at('Bo', 'Kit'), text: '' });
		expect(g.reply().offers).toEqual({
			rows: [
				{ row: g.field('Store', 'Weapons').value[0].id, name: 'Longbow' },
				{ row: g.field('Store', 'Weapons').value[1].id, name: 'Dagger' }
			],
			more: 0
		});
		g.send('bob', { t: 'offers', ...g.at('Bo', 'Kit'), text: '75100' });
		expect(g.reply().offers.rows).toEqual([]);
		g.take('bob', 'Bo');
		const [thing, field] = g.source.split('!');
		expect(g.all('bob')).not.toMatch(new RegExp(`Price|75[12]00|Weapons|Store|${thing}|${field}`));
		expect(g.field('Bo', 'Kit', 'bob').from).toBe('#REF!');
	});

	it('fills no column that someone who may not read the source named', () => {
		const g = armed();
		g.take('bob', 'Bo');
		g.send('bob', { t: 'addColumn', ...g.at('Bo', 'Kit'), name: 'Price', kind: 'number' });
		g.take('bob', 'Bo', 1);
		const note = { ...g.at('Ada', 'Kit'), column: g.col('Ada', 'Kit', 'Note') };
		g.send('alice', { t: 'renameColumn', ...note, text: 'Price' });
		g.take('alice', 'Ada');
		g.cell('gina', 'Store', 'Weapons', 0, 'Price', '75300');
		expect(g.all('bob') + g.all('alice')).not.toMatch(/75[123]00/);
		// Nor by turning a formula of that name into a number, or by a copy that the GM pastes.
		const kit = g.at('Ada', 'Kit');
		g.send('alice', { t: 'removeColumn', ...note });
		g.send('gina', { t: 'addColumn', ...kit, name: 'Price', kind: 'formula' });
		const column = g.col('Ada', 'Kit', 'Price');
		g.send('alice', { t: 'columnKind', ...kit, column, kind: 'number' });
		const box = { x: 0, y: 0, w: 200, h: 200 };
		const copy = { ...g.field('Bo', 'Kit'), id: 'copy', label: 'Copy', tab: 'main', box };
		g.send('gina', { t: 'addFields', id: g.thing('Bo').id, fields: [copy] });
		// Nor in the file they may be saved to and opened from.
		g.reopen();
		g.cell('gina', 'Store', 'Weapons', 0, 'Price', '75400');
		expect(g.all('bob') + g.all('alice')).not.toMatch(/75[1234]00/);
		// The GM, who may read it, shares it by naming the column.
		const price = { ...g.at('Bo', 'Kit'), column: g.col('Bo', 'Kit', 'Price') };
		g.send('gina', { t: 'renameColumn', ...price, text: 'Cost' });
		g.send('gina', { t: 'renameColumn', ...price, text: 'Price' });
		expect(g.cells('bob', 'Bo', 'Kit')[0]).toMatchObject({ Price: 75400 });
	});

	it('is followed itself, down a chain of tables', () => {
		const g = armed();
		g.take('bob', 'Bo');
		const { id, field } = g.at('Bo', 'Kit');
		g.make('alice', 'Ada', 'Pouch', { Name: 'text', Damage: 'number' });
		g.send('alice', { t: 'drawFrom', ...g.at('Ada', 'Pouch'), from: `${id}!${field}` });
		const row = g.field('Bo', 'Kit').value[0].id;
		g.send('alice', { t: 'takeRow', ...g.at('Ada', 'Pouch'), row });
		g.cell('gina', 'Store', 'Weapons', 0, 'Damage', '13');
		expect(g.cells('alice', 'Ada', 'Pouch')).toEqual([{ Name: 'Longbow', Damage: 13 }]);
	});

	it('is blank where its source hides a cell', () => {
		const g = armed();
		const at = g.at('Store', 'Weapons');
		g.send('gina', {
			t: 'columnFormula',
			...at,
			column: g.col('Store', 'Weapons', 'Damage'),
			part: 'showIf',
			text: 'Price>80000'
		});
		g.take('bob', 'Bo');
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Longbow' }]);
		g.cell('gina', 'Store', 'Weapons', 0, 'Price', '80001');
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Longbow', Damage: 8 }]);
	});

	it('stops when whoever set the source may read it no more', () => {
		const g = game();
		g.make('alice', 'Ada', 'Kit', { Name: 'text', Damage: 'number' }, [['Bow', '8']]);
		g.make('bob', 'Bo', 'Kit', { Name: 'text', Damage: 'number' });
		const { id, field } = g.at('Ada', 'Kit');
		g.send('bob', { t: 'drawFrom', ...g.at('Bo', 'Kit'), from: `${id}!${field}` });
		const take = { t: 'takeRow', ...g.at('Bo', 'Kit'), row: g.field('Ada', 'Kit').value[0].id };
		g.send('bob', take);
		g.send('alice', { t: 'open', id, who: [] });
		g.cell('alice', 'Ada', 'Kit', 0, 'Damage', '31');
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Bow', Damage: 8 }]);
		expect(() => g.send('bob', take)).toThrow("isn't there any more");
	});

	it('fills a row by a choice, and again by the next', () => {
		const g = armed();
		g.send('bob', {
			t: 'columnKind',
			...g.at('Bo', 'Kit'),
			column: g.col('Bo', 'Kit', 'Note'),
			kind: 'choice'
		});
		const column = g.col('Bo', 'Kit', 'Note');
		g.send('gina', { t: 'drawFrom', ...g.at('Bo', 'Kit'), column, from: g.source });
		g.send('bob', { t: 'addRow', ...g.at('Bo', 'Kit'), text: '' });
		const row = g.field('Bo', 'Kit').value[0].id;
		const pick = (i: number) =>
			g.send('bob', {
				t: 'pickRow',
				...g.at('Bo', 'Kit'),
				row,
				column,
				take: g.field('Store', 'Weapons').value[i].id
			});
		pick(0);
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Longbow', Damage: 8, Note: 'Longbow' }]);
		pick(1);
		expect(g.cells('bob', 'Bo', 'Kit')).toEqual([{ Name: 'Dagger', Damage: 4, Note: 'Dagger' }]);
		expect(g.undo('bob')).toBe(true);
		expect(g.cells('bob', 'Bo', 'Kit')[0].Damage).toBe(8);
	});

	it('is still followed by a copy the GM pastes, and by no copy of a player', () => {
		const g = armed();
		g.take('bob', 'Bo');
		for (const as of ['gina', 'bob']) {
			const copy = { ...g.field('Bo', 'Kit', as), id: `of-${as}`, label: as, tab: 'main' };
			const box = { x: 0, y: 0, w: 200, h: 200 };
			g.send(as, { t: 'addFields', id: g.thing('Bo').id, fields: [{ ...copy, box }] });
		}
		g.cell('gina', 'Store', 'Weapons', 0, 'Damage', '9');
		expect(g.cells('bob', 'Bo', 'gina')).toEqual([{ Name: 'Longbow', Damage: 9 }]);
		expect(g.cells('bob', 'Bo', 'bob')).toEqual([{ Name: 'Longbow', Damage: 8 }]);
		expect(g.field('Bo', 'bob', 'bob')).not.toHaveProperty('from');
	});

	it('can not be forged in a pasted table', () => {
		const g = armed();
		const row = g.field('Store', 'Weapons').value[0].id;
		g.send('bob', {
			t: 'place',
			id: g.thing('Bo').id,
			at: [{ id: g.at('Bo', 'Might').field, box: { x: 0 } }]
		});
		const { tabs } = g.thing('Bo');
		const mine = {
			id: 'loot',
			label: 'Loot',
			kind: 'table',
			tab: tabs![0].id,
			box: { x: 0, y: 0, w: 200, h: 200 },
			from: `{GM}${g.source}`,
			columns: [
				{ id: 'a', name: 'Name', kind: 'text' },
				{ id: 'b', name: 'Price', kind: 'number' }
			],
			value: [{ id: 'r', cells: {}, link: { table: `{GM}${g.source}`, row } }]
		};
		g.send('bob', { t: 'addFields', id: g.thing('Bo').id, fields: [mine] });
		g.cell('gina', 'Store', 'Weapons', 0, 'Price', '75300');
		expect(g.cells('bob', 'Bo', 'Loot')).toEqual([{}]);
		expect(() => g.send('bob', { t: 'offers', ...g.at('Bo', 'Loot'), text: '' })).toThrow();
		const bad = { ...mine, id: 'more', value: [{ id: 'r', cells: { a: { evil: 1 } } }] };
		expect(() => g.send('bob', { t: 'addFields', id: g.thing('Bo').id, fields: [bad] })).toThrow();
	});
});

it('a saved table comes back the same, and its rows still follow', () => {
	const g = armed();
	g.take('bob', 'Bo');
	g.send('gina', { t: 'cards', ...g.at('Bo', 'Kit'), on: true });
	const cells = g.cells('gina', 'Bo', 'Kit');
	const { columns } = g.field('Bo', 'Kit');
	const file = g.reopen();
	expect(g.cells('gina', 'Bo', 'Kit')).toEqual(cells);
	expect(g.field('Bo', 'Kit').columns).toEqual(columns);
	expect(columns.every((c) => c.box)).toBe(true);
	g.cell('gina', 'Store', 'Weapons', 0, 'Damage', '11');
	expect(g.cells('gina', 'Bo', 'Kit')[0].Damage).toBe(11);
	const { tree } = readSystem(file);
	expect(writeSystem(tree, 'DiceBot').room.holds).toHaveLength(3);
});
