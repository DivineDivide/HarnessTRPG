import { describe, expect, it } from 'vitest';
import type { Resource, Row } from './fields';
import { fieldOf } from './fields';
import type { ClientMessage, Line, ViewField, ViewRow } from './protocol';
import { read } from './say';
import { SYSTEMS } from './systems';
import { lineOf, Table } from './table';

// Its words and the generator are plain scripts, whose shape nothing declares.
type Script = Record<string, any>;
const scripts = import.meta.glob<Script>('../../../scripts/coc7/*.mjs', { eager: true });
const script = (name: string) => scripts[`../../../scripts/coc7/${name}.mjs`];
const { tables } = script('make');
const WORDS: Script = { coc7: script('en').default, 'coc7-zh': script('zh').default };

describe.each(Object.entries(WORDS))('%s', (file, given) => {
	const w = given as Script;
	const { labels: l, moves: m, levels, says } = w;

	/** Gina keeps the table, Alice plays Edith and Bob plays Tom. */
	function game() {
		const table = Table.create(SYSTEMS[file], { id: 'gina', name: 'Gina' });
		for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
		table.settle();
		const queue: number[] = [];
		table.roller = () => {
			if (!queue.length) throw new Error('more dice than expected');
			return queue.shift()!;
		};
		let told: Record<string, Line | undefined> = {};
		const send = (as: string, msg: ClientMessage, ...dice: number[]) => {
			queue.splice(0, Infinity, ...dice);
			let done;
			try {
				done = table.handle(as, msg);
			} catch (e) {
				table.rollback();
				throw e;
			}
			const { log } = done;
			told = Object.fromEntries(['gina', 'alice', 'bob'].map((p) => [p, log && lineOf(log, p)]));
			table.changes();
			table.settle();
			expect(queue, 'dice left over').toEqual([]);
			return done;
		};
		const find = (as: string, name: string, parent?: string) =>
			table.view(as).things.find((t) => t.name === name && (!parent || t.parent === parent));
		const id = (name: string, parent?: string) => find('gina', name, parent)!.id;
		const field = (who: string, label: string, as = 'gina') =>
			fieldOf(find(as, who)!, label) as ViewField;
		const value = (who: string, label: string) => field(who, label).value;
		const row = (who: string, label: string, key: string) =>
			(value(who, label) as ViewRow[]).find((r) => r.id === key)!;
		const press = (as: string, who: string, name: string, ...dice: number[]) =>
			send(as, { t: 'press', id: id(name, id(who)) }, ...dice);
		const roll = (
			as: string,
			who: string,
			at: string,
			column: string,
			key: string,
			...dice: number[]
		) => send(as, { t: 'press', id: id(who), field: field(who, at).id, column, row: key }, ...dice);
		const type = (as: string, who: string, label: string, text: string) =>
			send(as, { t: 'field', id: id(who), field: field(who, label).id, text });
		send('gina', { t: 'owner', id: id(w.edith.name), owner: 'alice' });
		send('gina', { t: 'owner', id: id(w.tom.name), owner: 'bob' });
		const last = (who: string) => String(value(who, l.result)).replaceAll('\u2007', '');
		return { table, send, find, id, field, value, row, press, roll, type, last, told: () => told };
	}
	const [E, T] = [w.edith.name, w.tom.name];

	it('is what its words and the generator make', () => {
		expect(SYSTEMS[file]).toEqual(JSON.parse(JSON.stringify(tables[file])));
	});

	it('works out every number of a sheet, and nothing on it fails', () => {
		const { value, table, row } = game();
		for (const who of ['gina', 'alice', 'bob'])
			for (const t of table.view(who).things)
				for (const f of t.fields) {
					expect(f.why ?? f.offWhy, `${t.name} ${f.label}`).toBeUndefined();
					if (f.kind === 'table')
						for (const r of f.value as ViewRow[])
							expect(r.why, `${t.name} ${f.label}`).toBeUndefined();
				}
		expect([l.db, l.build, l.move].map((x) => value(E, x))).toEqual(['0', '0', '8']);
		expect([l.db, l.build, l.move].map((x) => value(T, x))).toEqual(['1d4', '1', '8']);
		expect([value(E, l.hp), value(E, l.san), value(E, l.mp)]).toEqual([
			{ cur: 10, max: 10 },
			{ cur: 60, max: 99 },
			{ cur: 12, max: 12 }
		]);
		// Both spend all their points.
		for (const who of [E, T])
			expect([l.occ_left, l.int_left, l.sum].map((x) => value(who, x))).toEqual(['0', '0', '460']);
		expect(row(E, l.skills, 'spot').cells).toMatchObject({
			...{ s_total: '60', s_half: '30', s_fifth: '12' }
		});
		expect(row(T, l.skills, 'dodge').cells.s_total).toBe('47');
		expect(row(E, l.skills, 'own').cells.s_total).toBe('80');
		expect(row(T, l.weapons, 'wrench').cells.w_total).toBe('50');
		expect([l.cash_start, l.assets, l.spend].map((x) => value(E, x))).toEqual(['50', '1250', '10']);
	});

	it('rolls a skill, tells everyone how it went, and ticks what passed', () => {
		const { roll, row, last, told, value } = game();
		roll('alice', E, l.skills, 's_roll', 'spot', 30);
		expect(last(E)).toBe(`30/60 ${w.skills.spot[0]} · ${levels.hard}`);
		expect(told().bob!.roll).toMatchObject({
			faces: [[100, 30]],
			out: String(value(E, l.result)).trim()
		});
		expect(row(E, l.skills, 'spot').cells.s_tick).toEqual([true]);
		roll('alice', E, l.skills, 's_roll', 'listen', 46);
		expect(last(E)).toBe(`46/45 ${w.skills.listen[0]} · ${levels.failure}`);
		expect(row(E, l.skills, 'listen').cells.s_tick).toEqual([false]);
		roll('alice', E, l.skills, 's_roll', 'credit', 1);
		expect(last(E)).toContain(levels.critical);
		expect(row(E, l.skills, 'credit').cells.s_tick).toEqual([false]);
	});

	it('knows each level, and a fumble by how good the skill is', () => {
		const { roll, last } = game();
		const went = (key: string, n: number) => {
			roll('alice', E, l.skills, 's_roll', key, n);
			return last(E).split(' · ')[1];
		};
		expect([1, 12, 13, 30, 31, 60, 61, 99, 100].map((n) => went('spot', n))).toEqual([
			...[levels.critical, levels.extreme, levels.hard, levels.hard, levels.regular],
			...[levels.regular, levels.failure, levels.failure, levels.fumble]
		]);
		expect([95, 96].map((n) => went('listen', n))).toEqual([levels.failure, levels.fumble]);
		expect(went('mythos', 5)).toBe(levels.failure);
	});

	it('counts bonus and penalty dice for one roll', () => {
		const { roll, type, value, last, row } = game();
		type('alice', E, l.bonus, '1');
		roll('alice', E, l.skills, 's_roll', 'spot', 5, 6, 2);
		expect(last(E)).toContain('25/60');
		expect(value(E, l.bonus)).toBe(0);
		expect(row(E, l.skills, 'spot').cells.s_tick).toEqual([false]);
		type('alice', E, l.bonus, '-2');
		roll('alice', E, l.chars, 'ch_roll', 'DEX', 5, 6, 2, 9);
		expect(last(E)).toBe(`95/60 ${w.chars.DEX} · ${levels.failure}`);
	});

	it('pushes a failure once, or passes it with Luck, and never both', () => {
		const { roll, press, last, value } = game();
		const dead = "None of its rules' conditions hold now.";
		expect(() => press('alice', E, m.push)).toThrow(dead);
		roll('alice', E, l.skills, 's_roll', 'spot', 70);
		press('alice', E, m.push, 65);
		expect(last(E)).toBe(`65/60 ${w.skills.spot[0]} · ${levels.failure}${says.pushed}`);
		expect(() => press('alice', E, m.push)).toThrow(dead);
		expect(() => press('alice', E, m.spend)).toThrow(dead);
		roll('alice', E, l.skills, 's_roll', 'spot', 70);
		press('alice', E, m.spend);
		expect(last(E)).toBe(
			`70/60 ${w.skills.spot[0]} · ${levels.regular}${says.spent[0]}10${says.spent[1]}`
		);
		expect(value(E, l.luck)).toBe(45);
		expect(() => press('alice', E, m.push)).toThrow(dead);
		// 50 short, with 45 Luck left; and a fumble is final.
		roll('alice', E, l.skills, 's_roll', 'track', 60);
		expect(() => press('alice', E, m.spend)).toThrow(dead);
		roll('alice', E, l.skills, 's_roll', 'spot', 100);
		expect(() => press('alice', E, m.push)).toThrow(dead);
		press('alice', E, m.luck, 46);
		expect(last(E)).toBe(`46/45 ${l.luck} · ${says.unlucky}`);
		expect(() => press('alice', E, m.push)).toThrow(dead);
	});

	it('takes sanity by the dice typed, and says when it is too much', () => {
		const { press, type, last, value } = game();
		const san = () => (value(E, l.san) as Resource).cur;
		press('alice', E, m.san, 60);
		expect([san(), last(E)]).toEqual([60, `60/60 SAN · ${says.kept}${says.loses}0`]);
		press('alice', E, m.san, 61, 4);
		expect([san(), value(E, l.lost)]).toEqual([56, 4]);
		type('alice', E, l.lose_ok, '1');
		type('alice', E, l.lose_no, '2d6+1');
		press('alice', E, m.san, 57, 3, 2);
		expect([san(), value(E, l.lost)]).toEqual([50, 10]);
		expect(last(E)).toContain(says.temporary);
		expect(last(E)).not.toContain(says.indefinite);
		press('alice', E, m.san, 50);
		expect(san()).toBe(49);
		// A fumble costs the most there is.
		press('alice', E, m.san, 100);
		expect(san()).toBe(36);
		expect(last(E)).toContain(says.indefinite);
		type('alice', E, l.lose_no, '1d100');
		press('alice', E, m.san, 80, 90);
		expect(san()).toBe(0);
		type('alice', E, l.san, '40');
		type('alice', E, l.lose_no, 'd6');
		press('alice', E, m.san, 80, 4);
		expect(san()).toBe(36);
		type('alice', E, l.lose_no, '10d6');
		press('alice', E, m.san, 80, ...Array.from({ length: 10 }, () => 2));
		expect(san()).toBe(16);
	});

	it('attacks, counts the shots, and adds the damage bonus', () => {
		const { roll, row, last } = game();
		roll('bob', T, l.weapons, 'w_go', 'shotgun', 40);
		expect(last(T)).toBe(`40/50 ${w.weapons.shotgun[0]} · ${levels.regular}`);
		expect(row(T, l.weapons, 'shotgun').cells.w_ammo).toBe(1);
		roll('bob', T, l.weapons, 'w_hit', 'shotgun', 1, 2, 3, 4);
		expect(last(T)).toBe(`${w.weapons.shotgun[0]}: 10${says.damage}`);
		roll('bob', T, l.weapons, 'w_hit', 'wrench', 7, 4);
		expect(last(T)).toBe(`${w.weapons.wrench[0]}: 11${says.damage}`);
	});

	it('grows the ticked skills after the case', () => {
		const { roll, press, row } = game();
		roll('bob', T, l.skills, 's_roll', 'spot', 10);
		roll('bob', T, l.skills, 's_roll', 'climb', 10);
		press('bob', T, m.grow, 50, 80, 6);
		const at = (key: string) => row(T, l.skills, key).cells;
		expect([at('climb').s_total, at('climb').s_tick]).toEqual(['50', [false]]);
		expect([at('spot').s_total, at('spot').s_tick]).toEqual(['56', [false]]);
	});

	it('starts a new investigator from the template, with every skill', () => {
		const { table, send, id, press, value, row, type } = game();
		const template = table.view('gina').templates!.find((x) => x.thing.name === w.blank)!;
		send('gina', { t: 'addFrom', parent: id(w.mill), template: template.id, name: 'Nora' });
		expect(value('Nora', l.skills) as Row[]).toHaveLength(Object.keys(w.skills).length);
		send('gina', { t: 'owner', id: id('Nora'), owner: 'alice' });
		// Size, intelligence and education take two dice, the other five three.
		press('alice', 'Nora', m.dice, ...Array.from({ length: 21 }, () => 3));
		type('alice', 'Nora', l.age, '45');
		press('alice', 'Nora', m.fill, 2, 3, 4);
		expect([l.hp, l.mp, l.san].map((x) => value('Nora', x))).toEqual([
			{ cur: 10, max: 10 },
			{ cur: 9, max: 9 },
			{ cur: 45, max: 99 }
		]);
		expect([value('Nora', l.luck), value('Nora', l.move)]).toEqual([45, '6']);
		expect(row('Nora', l.skills, 'dodge').cells.s_total).toBe('22');
		expect(() => press('alice', 'Nora', m.dice)).toThrow('conditions');
		// Hurt, and pressed again, she stays hurt.
		type('alice', 'Nora', l.hp, '-4');
		press('alice', 'Nora', m.fill);
		expect(value('Nora', l.hp)).toEqual({ cur: 6, max: 10 });
		// And Luck that is all spent stays spent.
		type('alice', 'Nora', l.luck, '0');
		press('alice', 'Nora', m.fill);
		expect(value('Nora', l.luck)).toBe(0);
	});

	it('keeps from players what the Keeper has not shown, and lets them move a clue', () => {
		const { table, send, id, find } = game();
		const sent = JSON.stringify(table.view('alice'));
		for (const hidden of [w.silas, w.cellar, w.keeper.name, ...w.clues.page, ...w.keeper.truth])
			expect(sent).not.toContain(JSON.stringify(hidden).slice(1, -1));
		expect(sent).toContain(w.clues.letter[0]);
		send('alice', { t: 'move', id: id(w.clues.letter[0]), to: id(w.board), x: 2, y: 3 });
		expect(find('bob', w.clues.letter[0])).toMatchObject({ x: 2, y: 3 });
		send('gina', { t: 'seen', id: id(w.clues.page[0]), who: ['alice'] });
		expect(find('alice', w.clues.page[0])).toBeDefined();
		expect(find('bob', w.clues.page[0])).toBeUndefined();
	});

	it('rolls its Moves and typed checks by the 7th edition', () => {
		const { press, send, told } = game();
		press('gina', w.silas, m.attack, 25);
		expect(told().alice).toBeUndefined();
		send('alice', { t: 'say', text: '.ra 50' } as never, 20);
		expect(read(told().bob!.text)).toContain('Hard success');
	});
});
