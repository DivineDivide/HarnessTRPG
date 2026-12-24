import { parse } from 'engine/io';
import { describe, expect, it } from 'vitest';
import { fieldOf, type Resource } from '../fields';
import { fromDoc } from '../older';
import type { ClientMessage, ViewColumn, ViewRow, ViewRule } from '../protocol';
import { read } from '../say';
import { readSystem, writeSystem } from '../system';
import { readEntry, Table, type Kept } from '../table';
import showcase from '../testing/showcase.json';

const PEOPLE = ['gina', 'alice', 'bob'];
/** Where a pasted field stands. */
const STANDS = { tab: 'main', box: { x: 0, y: 300, w: 96, h: 56 } };

/**
 * Gina's room, with a clock: Mira is Alice's and Bo is Bob's, each open to all, and the Cultist
 * is hidden, with a Move of his own.
 */
function game(faces: number[] = [4]) {
	const potion = { kind: 'move', name: 'Drink potion', fields: { Dice: '' } };
	const room = {
		kind: 'room',
		name: 'R',
		holds: [
			{ kind: 'character', name: 'Mira', open: 'all', fields: { HP: [7, 12] }, holds: [potion] },
			{
				kind: 'character',
				name: 'Bo',
				open: 'all',
				fields: { HP: [9, 9], Notes: 'none', Might: 3 },
				holds: [
					{ kind: 'move', name: 'Peek', fields: { Dice: '' } },
					{ kind: 'move', name: 'Shoot', fields: { Dice: '1d6' } }
				]
			},
			{
				kind: 'character',
				name: 'Cultist',
				seen: 'gm',
				fields: { HP: [45678, 98765], Doom: 0 },
				holds: [{ kind: 'move', name: 'Ritual', fields: { Dice: '' } }]
			}
		]
	};
	const file = { format: 2, dice: 'DiceBot', room };
	let table = Table.create(file, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);

	/** What the room keeps of a step, so that Back and Undo find it. */
	let turns: { clock: string; to: number; step: Kept; undone?: boolean }[] = [];
	const steps: Record<string, Kept> = {};
	let i = 0;
	const wire = () => {
		table.roller = () => faces[i++ % faces.length];
		table.turnTo = ({ clock, to }) =>
			turns.filter((x) => x.clock === clock && x.to === to && !x.undone).at(-1)?.step;
	};
	wire();
	let heard: Record<string, string> = {};
	let reply: unknown;
	const send = (as: string, m: object) => {
		try {
			const before = Object.fromEntries(PEOPLE.map((p) => [p, JSON.stringify(table.view(p))]));
			const { log, reply: said, turn, pressed, unseen } = table.handle(as, m as ClientMessage);
			reply = said;
			heard = Object.fromEntries(
				PEOPLE.map((p) => [p, (log && read(readEntry(log, p) ?? '')) || ''])
			);
			const { step } = table.changes();
			const kept = JSON.parse(JSON.stringify({ ...step, ...(pressed && { pressed }) })) as Kept;
			table.settle();
			if (step.done.length && !unseen) steps[as] = kept;
			if (turn) turns.push({ ...turn, step: kept });
			return PEOPLE.filter((p) => JSON.stringify(table.view(p)) !== before[p]);
		} catch (e) {
			table.rollback();
			throw e;
		}
	};
	const thing = (name: string, as = 'gina') => table.view(as).things.find((t) => t.name === name)!;
	const at = (name: string, label: string) => ({
		id: thing(name).id,
		field: fieldOf(thing(name), label)!.id
	});
	const field = (name: string, label: string, as = 'gina') =>
		fieldOf(thing(name, as), label) as unknown as {
			columns: ViewColumn[];
			value: ViewRow[];
			rules?: ViewRule[];
		};
	const col = (name: string, label: string, column: string) => ({
		...at(name, label),
		column: field(name, label).columns.find((c) => c.name === column)!.id
	});
	/** A rule as someone writes it: what it hears, its condition, then its lines. */
	const rule = (as: string, on: object, when: object, cond: string, ...lines: string[]) => {
		send(as, { t: 'addRule', ...on, when });
		const { id, field: f, column } = on as { id: string; field: string; column?: string };
		const has = table
			.view('gina')
			.things.find((t) => t.id === id)!
			.fields.find((x) => x.id === f)!;
		const own = column ? has.columns!.find((c) => c.id === column)! : has;
		const { id: r } = own.rules!.at(-1)!;
		const here = { t: 'ruleText', ...on, rule: r };
		if (cond) send(as, { ...here, text: cond });
		lines.forEach((text, line) => send(as, { ...here, line, text }));
		return { ...on, rule: r };
	};
	const press = (name: string) => ({ press: `${thing(name).id}!` });
	/** A table with these columns, their kinds, and rows. */
	const list = (as: string, name: string, label: string, cols: object, ...rows: unknown[][]) => {
		send(as, { t: 'addField', id: thing(name).id, label, text: '', kind: 'table' });
		for (const [name_, kind] of Object.entries(cols))
			send(as, { t: 'addColumn', ...at(name, label), name: name_, kind });
		for (const [first, ...rest] of rows) {
			send(as, { t: 'addRow', ...at(name, label), text: first });
			const row = field(name, label).value.at(-1)!.id;
			rest.forEach((text, i) =>
				send(as, {
					t: 'cell',
					...col(name, label, Object.keys(cols)[i]),
					row,
					text: String(text)
				})
			);
		}
	};
	send('gina', {
		t: 'addField',
		id: table.view('gina').room,
		label: 'Turn',
		text: '',
		kind: 'clock'
	});
	send('gina', { t: 'owner', id: thing('Mira').id, owner: 'alice' });
	send('gina', { t: 'owner', id: thing('Bo').id, owner: 'bob' });
	const clock = at('R', 'Turn');
	const now = () => fieldOf(thing('R'), 'Turn')!.value as unknown as number;
	return {
		send,
		thing,
		at,
		field,
		col,
		rule,
		press,
		list,
		clock,
		now,
		turn: { tick: `${clock.id}!${clock.field}` },
		next: (as = 'gina', seen = now()) => send(as, { t: 'next', ...clock, at: seen }),
		back: (as = 'gina', seen = now()) => send(as, { t: 'back', ...clock, at: seen }),
		push: (as: string, name: string) => send(as, { t: 'press', id: thing(name).id }),
		hp: (name: string) => (fieldOf(thing(name), 'HP')!.value as Resource).cur,
		cell: (name: string, label: string, column: string, row = 0) =>
			field(name, label).value[row]?.cells[col(name, label, column).column],
		heard: () => heard,
		reply: () => JSON.stringify(reply ?? ''),
		steps,
		undo: (as: string, again = false) => {
			const did = table.takeBack(as, steps[as], again);
			for (const t of turns) if (t.step === steps[as]) t.undone = !again;
			table.changes();
			table.settle();
			return did;
		},
		sent: (as: string) => JSON.stringify(table.view(as)),
		table: () => table,
		saved: () => writeSystem(table.tree, 'DiceBot'),
		/** The room saved as a file and opened again, by its GM. */
		reopen: () => {
			const saved = JSON.parse(JSON.stringify(writeSystem(table.tree, 'DiceBot')));
			const { tree } = readSystem(saved);
			table = new Table({ ...table.about, root: tree.rootId }, tree.all());
			turns = [];
			wire();
		}
	};
}

/** Mira's potion, and a poison that takes a point of her HP each turn while it lasts. */
function potion(faces?: number[]) {
	const g = game(faces);
	g.list('alice', 'Mira', 'Statuses', { Stacks: 'number', Left: 'number' }, ['Poison', 1, 3]);
	g.list('alice', 'Mira', 'Inventory', { Qty: 'number' }, ['Healing potion', 2]);
	const drink = g.press('Drink potion');
	const hp = g.at('Mira', 'HP');
	g.rule(
		'alice',
		hp,
		drink,
		'COUNTIF(Inventory[Name], "Healing potion") * SUMIF(Inventory[Name], "Healing potion", Inventory[Qty]) > 0',
		'HP += 1d6'
	);
	g.rule('alice', hp, g.turn, 'SUMIF(Statuses[Name], "Poison", Statuses[Left]) > 0', 'HP -= 1');
	const qty = g.col('Mira', 'Inventory', 'Qty');
	g.rule('alice', qty, drink, 'AND(Name = "Healing potion", Qty > 0)', 'Qty -= 1');
	const left = g.col('Mira', 'Statuses', 'Left');
	g.rule('alice', left, g.turn, 'Left > 0', 'Left -= 1');
	return g;
}

describe('a potion and a turn', () => {
	it('drinks one, then counts a turn, and takes the turn back exactly', () => {
		const g = potion();
		g.push('alice', 'Drink potion');
		expect([g.hp('Mira'), g.cell('Mira', 'Inventory', 'Qty')]).toEqual([11, 1]);
		expect(g.heard().bob).toBe(
			'Drink potion · Mira: HP 7/12 → 11/12, Inventory Healing potion: Qty 2 → 1 (1d6=4)'
		);
		const before = g.sent('gina');
		g.next();
		expect([g.now(), g.hp('Mira'), g.cell('Mira', 'Statuses', 'Left')]).toEqual([2, 10, 2]);
		expect(g.heard().gina).toBe('Turn 1 → 2 · Mira: HP 11/12 → 10/12, Statuses Poison: Left 3 → 2');
		g.back();
		expect(g.sent('gina')).toBe(before);
		expect(g.heard().alice).toBe(
			'Back: Turn 2 → 1 · Mira: HP 10/12 → 11/12, Statuses Poison: Left 2 → 3'
		);
	});

	it('is one step to undo, with the numbers the dice gave', () => {
		const g = potion([4, 6]);
		g.push('alice', 'Drink potion');
		expect(g.undo('alice')).toBe(true);
		expect([g.hp('Mira'), g.cell('Mira', 'Inventory', 'Qty')]).toEqual([7, 2]);
		expect(g.undo('alice', true)).toBe(true);
		expect([g.hp('Mira'), g.cell('Mira', 'Inventory', 'Qty')]).toEqual([11, 1]);
	});

	it('is greyed out for want of a potion, and a press by hand is refused alike', () => {
		const g = potion([1]);
		g.push('alice', 'Drink potion');
		expect(g.thing('Drink potion', 'alice').does!.dead).toBeUndefined();
		g.push('alice', 'Drink potion');
		expect(read(g.thing('Drink potion', 'alice').does!.dead!)).toMatch(/conditions hold now/);
		expect(() => g.push('alice', 'Drink potion')).toThrow(/conditions hold now/);
		expect(g.hp('Mira')).toBe(9);
	});

	it('goes back through turns long ago, but for what someone has changed since', () => {
		const g = potion();
		g.next();
		g.next();
		g.next();
		expect([g.hp('Mira'), g.cell('Mira', 'Statuses', 'Left')]).toEqual([4, 0]);
		g.next();
		expect([g.now(), g.hp('Mira')]).toEqual([5, 4]);
		g.send('alice', { t: 'field', ...g.at('Mira', 'HP'), text: '6' });
		g.back();
		g.back();
		// The last poisoned turn left 4, which is 6 now: only its count comes back.
		expect([g.hp('Mira'), g.cell('Mira', 'Statuses', 'Left')]).toEqual([6, 1]);
		g.send('alice', { t: 'field', ...g.at('Mira', 'HP'), text: '5' });
		g.back();
		g.back();
		expect([g.now(), g.hp('Mira'), g.cell('Mira', 'Statuses', 'Left')]).toEqual([1, 7, 3]);
		expect(() => g.back()).toThrow(/first turn/);
	});

	it('comes back the same from a file, and still works', () => {
		const g = potion();
		const saved = JSON.stringify(g.saved());
		// Alice's own rights stay with her sheet's owner: no name of a person is in a file.
		expect(saved).not.toContain('{alice}');
		g.reopen();
		g.send('gina', { t: 'owner', id: g.thing('Mira').id, owner: 'alice' });
		g.push('alice', 'Drink potion');
		expect(g.heard().bob).toBe(
			'Drink potion · Mira: HP 7/12 → 11/12, Inventory Healing potion: Qty 2 → 1 (1d6=4)'
		);
		const clock = g.at('R', 'Turn');
		g.send('gina', { t: 'next', ...clock, at: 1 });
		expect(g.heard().bob).toBe('Turn 1 → 2 · Mira: HP 11/12 → 10/12, Statuses Poison: Left 3 → 2');
	});
});

describe('a clock', () => {
	it('moves once for two people who press Next at the same reading', () => {
		const g = game();
		g.next('gina', 1);
		g.next('gina', 1);
		expect([g.now(), g.heard().gina]).toEqual([2, '']);
	});

	it('is moved only by who may change its thing, and is in reach of no other hand', () => {
		const g = game();
		expect(() => g.next('bob')).toThrow(/isn't yours to change/);
		expect(() => g.back('bob')).toThrow(/isn't yours to change/);
		expect(() => g.send('gina', { t: 'field', ...g.clock, text: '9' })).toThrow(/Next and Back/);
		const wrong = [{ field: 'x' }, { id: 'x' }, { at: 'now' }, { at: null }, { at: 7 }];
		for (const w of wrong)
			try {
				g.send('gina', { t: 'next', ...g.clock, at: 1, ...w });
			} catch (e) {
				expect((e as Error).message).toMatch(/gone/);
			}
		expect(g.now()).toBe(1);
	});

	it('is made on anything, several on one, each by its name', () => {
		const g = game();
		for (const label of ['Round', 'Wounds'])
			g.send('bob', { t: 'addField', id: g.thing('Bo').id, label, text: '', kind: 'clock' });
		const round = g.at('Bo', 'Round');
		g.send('bob', { t: 'next', ...round, at: 1 });
		expect(g.heard().alice).toBe('Bo: Round 1 → 2');
		expect(fieldOf(g.thing('Bo', 'alice'), 'Wounds')!.value).toBe(1);
	});

	it('counts down the ready-made statuses, when the room has one', () => {
		const g = game();
		g.send('bob', {
			t: 'addField',
			id: g.thing('Bo').id,
			label: 'States',
			text: '',
			kind: 'table'
		});
		g.send('bob', { t: 'readyTable', ...g.at('Bo', 'States'), ready: 'Statuses' });
		g.send('bob', { t: 'addRow', ...g.at('Bo', 'States'), text: 'Stun' });
		const row = g.field('Bo', 'States').value[0].id;
		g.send('bob', { t: 'cell', ...g.col('Bo', 'States', 'Left'), row, text: '2' });
		for (let i = 0; i < 3; i++) g.next();
		expect([g.now(), g.cell('Bo', 'States', 'Left')]).toEqual([4, 0]);
	});

	it('counts them down as well with columns in another language', () => {
		const g = game();
		const id = g.thing('Bo').id;
		g.send('bob', { t: 'addField', id, label: '狀態', text: '', kind: 'table' });
		const names = ['名稱', '層數', '剩餘'];
		g.send('bob', { t: 'readyTable', ...g.at('Bo', '狀態'), ready: 'Statuses', names });
		g.send('bob', { t: 'addRow', ...g.at('Bo', '狀態'), text: '暈眩' });
		const row = g.field('Bo', '狀態').value[0].id;
		g.send('bob', { t: 'cell', ...g.col('Bo', '狀態', '剩餘'), row, text: '2' });
		g.next();
		expect(g.cell('Bo', '狀態', '剩餘')).toBe(1);
	});
});

describe('what a rule may do', () => {
	it('adds and takes out rows, and writes every kind it can', () => {
		const g = game([3, 5, 2]);
		const bo = g.at('Bo', 'HP');
		g.list('bob', 'Bo', 'Statuses', { Marks: 'track' }, ['Stun']);
		g.send('bob', { t: 'addField', id: bo.id, label: 'Tags', text: 'human', kind: 'tags' });
		const peek = g.press('Peek');
		g.rule(
			'bob',
			bo,
			peek,
			'',
			'HP -= 2d6kh1',
			'Statuses += "Poison"',
			'Statuses -= "stun"',
			'Tags += "marked"',
			'Notes = "hit for " & (9 - HP)'
		);
		g.push('bob', 'Peek');
		expect(g.heard().alice).toBe(
			'Peek · Bo: HP 9/9 → 4/9, Statuses + Poison, Statuses - Stun, ' +
				'Tags human → human, marked, Notes "none" → "hit for 5" (2d6kh1={5 | 3}=5)'
		);
		// A row that a rule adds has boxes to tick, as one that is typed has.
		expect(g.cell('Bo', 'Statuses', 'Marks')).toEqual([false, false, false, false]);
		g.undo('bob');
		expect(g.field('Bo', 'Statuses').value.map((r) => Object.values(r.cells)[0])).toEqual(['Stun']);
	});

	it('adds a row of the table that a list draws on, which it follows, and leaves its cells be', () => {
		const g = game();
		g.list('gina', 'Cultist', 'Conditions', { Left: 'number', Effect: 'text' }, [
			'Poison',
			3,
			'Hurts'
		]);
		g.list('gina', 'Bo', 'States', { Effect: 'text', Left: 'number' });
		const from = g.at('Cultist', 'Conditions');
		g.send('gina', { t: 'drawFrom', ...g.at('Bo', 'States'), from: `${from.id}!${from.field}` });
		g.rule('bob', g.at('Bo', 'HP'), g.press('Peek'), '', 'States += "poison"');
		g.push('bob', 'Peek');
		expect(g.cell('Bo', 'States', 'Effect')).toBe('Hurts');
		expect(g.heard().bob).toBe('Peek · Bo: States + Poison');
		g.send('gina', {
			t: 'cell',
			...g.col('Cultist', 'Conditions', 'Effect'),
			row: g.field('Cultist', 'Conditions').value[0].id,
			text: 'Stings'
		});
		expect(g.cell('Bo', 'States', 'Effect')).toBe('Stings');
		expect(g.sent('bob')).not.toContain('Cultist');
		// A cell of its source's is not a rule's to change either.
		g.rule('gina', g.col('Bo', 'States', 'Left'), g.turn, 'Left > 0', 'Left -= 1');
		g.next();
		expect(g.heard().gina).toMatch(/Left follows the row it was taken from/);
		expect([g.now(), g.undo('bob'), g.field('Bo', 'States').value]).toEqual([1, true, []]);
		g.send('bob', {
			t: 'ruleText',
			...g.at('Bo', 'HP'),
			rule: g.field('Bo', 'HP').rules![0].id,
			line: 0,
			text: 'States += "Plague"'
		});
		g.push('bob', 'Peek');
		expect(g.heard().bob).toMatch(/the rule on HP failed/);
	});

	it('hears a button in a row of another thing, for whoever may press it there', () => {
		const g = game();
		g.list('gina', 'Cultist', 'Traps', { Spring: 'button' }, ['Pit']);
		const spring = g.col('Cultist', 'Traps', 'Spring');
		const far = { press: `${spring.id}!${spring.column}` };
		g.rule('gina', g.at('Bo', 'HP'), far, '', 'HP -= 2');
		expect(() => g.rule('bob', g.at('Bo', 'HP'), far, '', 'HP += 2')).toThrow(/gone/);
		g.send('gina', { t: 'press', ...spring, row: g.field('Cultist', 'Traps').value[0].id });
		expect(g.heard()).toEqual({
			gina: 'Spring · Traps Pit · Bo: HP 9/9 → 7/9',
			alice: 'Bo: HP 9/9 → 7/9',
			bob: 'Bo: HP 9/9 → 7/9'
		});
		expect(g.sent('bob')).not.toContain(spring.id);
	});

	it('goes with a copy of its thing, which hears what is its own', () => {
		const g = game();
		g.rule('gina', g.at('Bo', 'Might'), g.press('Peek'), '', 'Might += 1');
		g.send('gina', { t: 'copy', id: g.thing('Bo').id });
		const twin = g
			.table()
			.view('gina')
			.things.filter((t) => t.name === 'Bo')[1];
		const peek = g
			.table()
			.view('gina')
			.things.find((t) => t.parent === twin.id && t.name === 'Peek')!;
		g.send('gina', { t: 'press', id: peek.id });
		const might = (id: string) =>
			fieldOf(
				g
					.table()
					.view('gina')
					.things.find((t) => t.id === id)!,
				'Might'
			)!.value;
		expect([might(twin.id), might(g.thing('Bo').id)]).toEqual([4, 3]);
	});

	it('undoes all that the press did when a rule fails, and says why', () => {
		const g = potion();
		g.rule('gina', g.at('Mira', 'HP'), g.press('Drink potion'), '', 'HP = HP / 0');
		const before = g.sent('gina');
		g.push('alice', 'Drink potion');
		expect(g.sent('gina')).toBe(before);
		expect(g.heard().bob).toBe(
			'Drink potion changed nothing · Mira: the rule on HP failed. It divides by zero.'
		);
		expect(g.reply()).toContain('It divides by zero.');
		g.rule('gina', g.at('Mira', 'HP'), g.turn, '', 'HP = 1 / 0');
		g.next();
		expect([g.now(), g.heard().gina]).toEqual([
			1,
			'Turn stays at 1 · Mira: the rule on HP failed. It divides by zero.'
		]);
	});

	it('still rolls the dice of a Move, with what its rules do in the same line', () => {
		const g = game([6]);
		g.rule('bob', g.at('Bo', 'Might'), g.press('Shoot'), 'Might > 0', 'Might -= 1');
		g.push('bob', 'Shoot');
		expect(g.heard().alice).toBe('Bo · Shoot: (1D6) → 6 · Bo: Might 3 → 2');
		for (let i = 0; i < 3; i++) g.push('bob', 'Shoot');
		expect(g.heard().alice).toBe('Bo · Shoot: (1D6) → 6');
		expect(g.thing('Shoot', 'bob').does!.dead).toBeUndefined();
	});

	it('hears one press of the GM on every sheet', () => {
		const g = game([5, 2]);
		for (const name of ['Mira', 'Bo'])
			g.rule('gina', g.at(name, 'HP'), g.press('Ritual'), '', 'HP -= 1d6');
		g.push('gina', 'Ritual');
		// The Move is hidden, so the others hear only what it did to them.
		expect(g.heard()).toEqual({
			gina: 'Ritual · Mira: HP 7/12 → 2/12 (1d6=5) · Bo: HP 9/9 → 7/9 (1d6=2)',
			alice: 'Mira: HP 7/12 → 2/12 (1d6=5) · Bo: HP 9/9 → 7/9 (1d6=2)',
			bob: 'Mira: HP 7/12 → 2/12 (1d6=5) · Bo: HP 9/9 → 7/9 (1d6=2)'
		});
		expect(g.undo('gina')).toBe(true);
		expect([g.hp('Mira'), g.hp('Bo')]).toEqual([7, 9]);
	});

	it('runs one row for a button in it, and greys the button of a spent one', () => {
		const g = game();
		g.list('bob', 'Bo', 'Bag', { Qty: 'number', Use: 'button' }, ['Rope', 1], ['Torch', 3]);
		const use = { press: g.col('Bo', 'Bag', 'Use').column };
		g.rule('bob', g.col('Bo', 'Bag', 'Qty'), use, 'Qty > 0', 'Qty -= 1');
		const press = (row: number, as = 'bob') =>
			g.send(as, {
				t: 'press',
				...g.col('Bo', 'Bag', 'Use'),
				row: g.field('Bo', 'Bag').value[row].id
			});
		press(0);
		expect(g.heard()).toMatchObject({
			bob: 'Use · Bag Rope · Bo: Bag Rope: Qty 1 → 0',
			alice: 'Bo: Bag Rope: Qty 1 → 0'
		});
		expect([g.cell('Bo', 'Bag', 'Qty', 0), g.cell('Bo', 'Bag', 'Qty', 1)]).toEqual([0, 3]);
		const [rope, torch] = g.field('Bo', 'Bag', 'bob').value;
		expect([Object.keys(rope.dead ?? {}), torch.dead]).toEqual([[use.press], undefined]);
		expect(() => press(0)).toThrow(/conditions hold now/);
		expect(() => press(1, 'alice')).toThrow(/isn't yours to change/);
		expect(g.sent('alice')).not.toContain(use.press);
	});
});

describe('a file', () => {
	it('of a player holds what a button does as its rules alone, not as the page is told of it', () => {
		const g = game();
		g.list('bob', 'Bo', 'Bag', { Qty: 'number', Use: 'button' }, ['Rope', 1]);
		const use = { press: g.col('Bo', 'Bag', 'Use').column };
		g.rule('bob', g.col('Bo', 'Bag', 'Qty'), use, 'Qty > 0', 'Qty -= 1');
		expect(g.thing('Bo', 'bob').presses![use.press]).toHaveLength(1);
		expect(g.thing('Bo', 'alice').presses).toBeUndefined();
		g.send('bob', { t: 'export', id: g.thing('Bo').id });
		const { json } = JSON.parse(g.reply()) as { json: string };
		expect(json).toContain('"then"');
		expect(json).not.toMatch(/"(presses|does|dead|deaf)"/);
	});

	it('of the older sheet plays its rules here, to the same numbers', () => {
		const older = fromDoc(parse(JSON.stringify(showcase)), 'Showcase');
		const table = Table.create(older.file, { id: 'gina', name: 'Gina' });
		table.join('alice', 'Alice');
		table.roller = () => 4;
		const find = (name: string) => table.view('gina').things.find((t) => t.name === name)!;
		const send = (as: string, m: object) => {
			const { log } = table.handle(as, m as ClientMessage);
			const step = JSON.parse(JSON.stringify(table.changes().step)) as Kept;
			table.settle();
			return { step, line: log && read(readEntry(log, as) ?? '') };
		};
		const mira = find('Mira').id;
		send('gina', { t: 'owner', id: mira, owner: 'alice' });
		const potion = table.view('alice').things.find((t) => t.name === 'Drink potion')!;
		expect(send('alice', { t: 'press', id: potion.id }).line).toBe(
			'Drink potion · Mira: HP 7/12 → 11/12, Inventory Healing potion: Qty 2 → 1 (1d6=4)'
		);
		const clock = { id: find('Showcase').id, field: fieldOf(find('Showcase'), 'Turn')!.id };
		const before = JSON.stringify(find('Mira').fields);
		const { step, line } = send('gina', { t: 'next', ...clock, at: 1 });
		expect(line).toBe('Turn 1 → 2 · Mira: HP 11/12 → 10/12, Statuses Poison: Left 3 → 2');
		table.turnTo = () => step;
		send('gina', { t: 'back', ...clock, at: 2 });
		expect(JSON.stringify(find('Mira').fields)).toBe(before);
	});
});

describe('what a rule may not tell', () => {
	it('keeps a hidden thing that hears the turn out of all that others are sent', () => {
		const g = game();
		g.rule('gina', g.at('Cultist', 'Doom'), g.turn, '', 'Doom += 1');
		const changed = g.next();
		expect(changed).toEqual(PEOPLE);
		expect(g.heard()).toEqual({
			gina: 'Turn 1 → 2 · Cultist: Doom 0 → 1',
			alice: 'Turn 1 → 2',
			bob: 'Turn 1 → 2'
		});
		expect(g.sent('bob')).not.toMatch(/Cultist|Doom/);
		expect(g.sent('bob')).not.toContain(g.thing('Cultist').id);
		g.back();
		expect(g.heard()).toEqual({
			gina: 'Back: Turn 2 → 1 · Cultist: Doom 1 → 0',
			alice: 'Back: Turn 2 → 1',
			bob: 'Back: Turn 2 → 1'
		});
	});

	it('fails for a player who reads what they may not, and gives the number nowhere', () => {
		const g = game();
		const { id, field } = g.at('Cultist', 'HP');
		expect(() =>
			g.rule('bob', g.at('Bo', 'Notes'), g.press('Peek'), '', 'Notes = Cultist!HP')
		).toThrow(/nothing is called/);
		g.rule('bob', g.at('Bo', 'Notes'), g.press('Peek'), '', `Notes = "Got " & @{${id}!${field}}`);
		g.push('bob', 'Peek');
		expect(g.heard().bob).toMatch(/Peek changed nothing .* It reads something that isn't there/);
		expect(g.heard().bob + g.reply() + g.sent('bob')).not.toMatch(/45678|98765|Cultist/);
		expect(g.sent('bob')).not.toContain(id);
		// The GM's hand on another part of it makes no line of Bob's the GM's.
		const { rule } = { rule: g.field('Bo', 'Notes').rules!.at(-1)!.id };
		g.send('gina', { t: 'ruleText', ...g.at('Bo', 'Notes'), rule, text: 'Might > 0' });
		g.push('bob', 'Peek');
		expect(g.heard().bob + g.sent('bob')).not.toMatch(/45678|98765/);
	});

	it('says of a hidden Move what it says of one that is not there', () => {
		const g = game();
		const on = g.at('Bo', 'HP');
		const ritual = g.press('Ritual');
		const refusals = [ritual, { press: 'nowhere123!' }, { tick: 'nowhere123!x' }].map((when) => {
			try {
				return g.send('bob', { t: 'addRule', ...on, when });
			} catch (e) {
				return (e as Error).message;
			}
		});
		expect(new Set(refusals)).toEqual(new Set(['That is gone.']));
		// Pasted in whole, it is kept but silent, and reads as one that is gone.
		const rules = [ritual, { press: 'nowhere123!' }].map((when, i) => ({
			id: `r${i}`,
			when,
			then: ['HP -= 1', '{GM}HP -= 1']
		}));
		const f = { label: 'Pasted', kind: 'number', value: 5, ...STANDS, rules };
		g.send('bob', { t: 'addFields', id: on.id, fields: [f] });
		const [a, b] = g.field('Bo', 'Pasted', 'bob').rules!;
		expect(a.when).toEqual(b.when);
		expect(g.sent('bob')).not.toContain(ritual.press.slice(0, -1));
		g.rule('gina', g.at('Cultist', 'Doom'), ritual, '', 'Doom += 1');
		g.push('gina', 'Ritual');
		expect([g.hp('Bo'), g.heard().bob]).toEqual([9, '']);
		expect(g.field('Bo', 'Pasted').rules![0].deaf).toBe(true);
	});

	it('tells nothing of a hidden rule that hears a player’s own Move', () => {
		const g = game([2]);
		const bare = g.sent('bob');
		g.rule('gina', g.at('Cultist', 'Doom'), g.press('Shoot'), '', 'Doom += 1');
		g.rule('gina', g.at('Cultist', 'Doom'), g.press('Peek'), '', 'Doom += 1');
		expect(g.sent('bob')).toBe(bare);
		expect(g.thing('Peek', 'gina').does!.dead).toBeUndefined();
		// With dice it runs unseen, and is no step that Bob could undo.
		g.push('bob', 'Shoot');
		expect(g.heard()).toEqual({
			gina: 'Bo · Shoot: (1D6) → 2 · Cultist: Doom 0 → 1',
			alice: 'Bo · Shoot: (1D6) → 2',
			bob: 'Bo · Shoot: (1D6) → 2'
		});
		expect(g.steps.bob).toBeUndefined();
		// Without, a press that Bob's page greys out is refused, and does nothing there either.
		expect(() => g.push('bob', 'Peek')).toThrow(/no rule hears it/);
		// One that fails is told to the GM alone, and stops nothing of Bob's.
		g.rule('gina', g.at('Cultist', 'HP'), g.press('Peek'), '', 'HP = 1 / 0');
		g.rule('bob', g.at('Bo', 'Might'), g.press('Peek'), '', 'Might += 1');
		g.push('bob', 'Peek');
		expect(g.heard()).toEqual({
			gina: 'Peek · Bo: Might 3 → 4 · Cultist: the rule on HP failed. It divides by zero.',
			alice: 'Peek · Bo: Might 3 → 4',
			bob: 'Peek · Bo: Might 3 → 4'
		});
		expect(g.reply()).toBe('""');
	});

	it('takes back with a press what it did out of sight, and refuses by what is in sight', () => {
		const g = game();
		g.rule('gina', g.at('Cultist', 'Doom'), g.press('Peek'), '', 'Doom += 1');
		g.rule('bob', g.at('Bo', 'Might'), g.press('Peek'), '', 'Might += 1');
		const doom = () => fieldOf(g.thing('Cultist'), 'Doom')!.value;
		g.push('bob', 'Peek');
		expect([doom(), g.undo('bob'), doom()]).toEqual([1, true, 0]);
		g.push('bob', 'Peek');
		g.send('gina', { t: 'field', ...g.at('Bo', 'Might'), text: '9' });
		expect([g.undo('bob'), doom()]).toEqual([false, 1]);
	});

	it("shows a player what the GM's rule changes on their sheet, and no more", () => {
		const g = game([3]);
		const rule = g.rule(
			'gina',
			g.at('Bo', 'HP'),
			g.press('Peek'),
			'Cultist!HP > 60',
			'HP -= 1d6 + INT(Cultist!HP / 45000)'
		);
		const seen = () => g.heard().bob + g.reply() + g.sent('bob');
		expect(g.thing('Peek', 'bob').does!.dead).toBeUndefined();
		g.push('bob', 'Peek');
		expect(g.hp('Bo')).toBe(5);
		// With its dice, the rest of the sum would be the Cultist's.
		expect(g.heard()).toEqual({
			gina: 'Peek · Bo: HP 9/9 → 5/9 (1d6=3)',
			alice: 'Peek · Bo: HP 9/9 → 5/9',
			bob: 'Peek · Bo: HP 9/9 → 5/9'
		});
		expect(seen()).not.toMatch(/45678|98765|Cultist/);
		expect(seen()).toContain('#REF!');
		expect(g.sent('alice')).not.toContain('#REF!');
		// Whether it holds would tell of what it reads, so its Move looks as before.
		g.send('gina', { t: 'field', ...g.at('Cultist', 'HP'), text: '5' });
		expect(g.thing('Peek', 'bob').does!.dead).toBeUndefined();
		expect(read(g.thing('Peek').does!.dead!)).toMatch(/conditions hold now/);
		// Nor may Bob have the GM's line run when he likes.
		g.send('bob', { t: 'ruleText', ...rule, text: '' });
		g.push('bob', 'Peek');
		expect(g.heard().bob).toMatch(/It reads something that isn't there, or that it may not read/);
	});
});

describe('what comes by hand', () => {
	it('refuses rules that are not there, are not theirs, or are too many', () => {
		const g = game();
		const on = g.at('Bo', 'HP');
		const peek = g.press('Peek');
		const r = g.rule('bob', on, peek, '', 'HP -= 1');
		const bad: [object, RegExp][] = [
			[{ t: 'addRule', ...on, when: undefined }, /gone/],
			[{ t: 'addRule', ...on, when: { press: 5 } }, /gone/],
			[{ t: 'addRule', ...on, when: { ...peek, ...g.turn } }, /gone/],
			[{ t: 'addRule', ...on, column: 'x', when: peek }, /gone/],
			[{ t: 'addRule', id: on.id, field: 'x', when: peek }, /gone/],
			[{ t: 'addRule', ...g.at('Mira', 'HP'), when: peek }, /isn't yours to change/],
			[{ t: 'ruleText', ...on, rule: 'x', text: 'HP > 1' }, /gone/],
			[{ t: 'ruleText', ...r, line: 7, text: 'HP -= 1' }, /gone/],
			[{ t: 'ruleText', ...r, line: '0', text: 'HP -= 1' }, /gone/],
			[{ t: 'ruleText', ...r, text: 7 }, /not text/],
			[{ t: 'ruleText', ...r, text: 'x'.repeat(30_000) }, /at most/],
			[{ t: 'ruleText', ...r, text: '1+'.repeat(6000) }, /longer than/],
			[{ t: 'ruleText', ...r, line: 0, text: 'Mira!HP -= 1' }, /another thing/],
			[{ t: 'ruleText', ...r, line: 0, text: 'HP ** 2' }, /can't be read/],
			[{ t: 'ruleWhen', ...r, when: g.press('Ritual') }, /gone/],
			[{ t: 'removeRule', ...on, rule: 'x' }, /gone/]
		];
		for (const [m, why] of bad) expect(() => g.send('bob', m), JSON.stringify(m)).toThrow(why);
		for (let i = 1; i < 20; i++) g.send('bob', { t: 'addRule', ...on, when: peek });
		expect(() => g.send('bob', { t: 'addRule', ...on, when: peek })).toThrow(/at most 20 rules/);
		const rules = Array.from({ length: 5000 }, (_, i) => ({ id: `${i}`, when: peek, then: [] }));
		const f = { label: 'Many', kind: 'number', value: 1, ...STANDS, rules };
		expect(() => g.send('bob', { t: 'addFields', id: on.id, fields: [f] })).toThrow(/can't stand/);
		const press = { t: 'press', id: on.id, field: on.field, row: 'x', column: 'y' };
		expect(() => g.send('bob', press)).toThrow(/another kind/);
	});

	it('signs a pasted rule as whoever pastes it, however deep', () => {
		const g = game();
		const { id, field } = g.at('Cultist', 'HP');
		const then = [`{GM}Spy = @{${id}!${field}}`];
		const f = {
			id: 'spy',
			label: 'Spy',
			kind: 'number',
			value: 1,
			...STANDS,
			rules: [{ id: 'r', when: g.press('Peek'), if: `{GM}@{${id}!${field}} > 0`, then }]
		};
		g.send('bob', { t: 'addFields', id: g.thing('Bo').id, fields: [f] });
		expect(g.thing('Peek', 'bob').does!.dead).toBeUndefined();
		g.push('bob', 'Peek');
		expect(g.heard().bob).toMatch(/may not read/);
		expect(g.sent('bob')).not.toMatch(/45678|98765/);
	});
});
