import { describe, expect, it } from 'vitest';
import type { Resource, Row } from './fields';
import { fieldOf } from './fields';
import type { ClientMessage, Line, ViewField, ViewRow } from './protocol';
import { SYSTEMS } from './systems';
import { lineOf, Table } from './table';

// Its words and the generator are plain scripts, whose shape nothing declares.
type Script = Record<string, any>;
const scripts = import.meta.glob<Script>('../../../scripts/srd35/*.mjs', { eager: true });
const script = (name: string) => scripts[`../../../scripts/srd35/${name}.mjs`];
const { tables } = script('make');
const WORDS: Script = { srd35: script('en').default, 'srd35-zh': script('zh').default };

describe.each(Object.entries(WORDS))('%s', (file, given) => {
	const w = given as Script;
	const { labels: l, moves: m, says, skills: s, saves: v } = w;

	/** Gina keeps the table, Alice plays the fighter and Bob the wizard. */
	function game() {
		const table = Table.create(SYSTEMS[file], { id: 'gina', name: 'Gina' });
		for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
		table.settle();
		const queue: number[] = [];
		table.roller = () => {
			if (!queue.length) throw new Error('more dice than expected');
			return queue.shift()!;
		};
		let log: ReturnType<Table['handle']>['log'];
		/** What each is sent, worked out once between two messages: the rulebook is long. */
		const views = new Map<string, ReturnType<Table['view']>>();
		const view = (as: string) => {
			if (!views.has(as)) views.set(as, table.view(as));
			return views.get(as)!;
		};
		const send = (as: string, msg: ClientMessage, ...dice: number[]) => {
			views.clear();
			queue.splice(0, Infinity, ...dice);
			let done;
			try {
				done = table.handle(as, msg);
			} catch (e) {
				table.rollback();
				throw e;
			}
			log = done.log;
			table.changes();
			table.settle();
			expect(queue, 'dice left over').toEqual([]);
			return done;
		};
		const find = (as: string, name: string, parent?: string) =>
			view(as).things.find((t) => t.name === name && (!parent || t.parent === parent));
		// Ids stay as they are, so each is looked up once.
		const ids = new Map<string, string>();
		const once = (key: string, look: () => string) => {
			if (!ids.has(key)) ids.set(key, look());
			return ids.get(key)!;
		};
		const id = (name: string, parent = '') =>
			once(`${name} in ${parent}`, () => find('gina', name, parent)!.id);
		const field = (who: string, label: string, as = 'gina') =>
			fieldOf(find(as, who)!, label) as ViewField;
		const fieldId = (who: string, label: string) =>
			once(`${label} of ${who}`, () => field(who, label).id);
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
		) => send(as, { t: 'press', id: id(who), field: fieldId(who, at), column, row: key }, ...dice);
		const type = (as: string, who: string, label: string, text: string) =>
			send(as, { t: 'field', id: id(who), field: fieldId(who, label), text });
		send('gina', { t: 'owner', id: id(w.holt.name), owner: 'alice' });
		send('gina', { t: 'owner', id: id(w.quill.name), owner: 'bob' });
		const last = (who: string) => String(value(who, l.result));
		return {
			table,
			send,
			find,
			id,
			field,
			fieldId,
			value,
			row,
			press,
			roll,
			type,
			last,
			told: (who: string): Line | undefined => log && lineOf(log, who)
		};
	}
	const [H, Q] = [w.holt.name, w.quill.name];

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
							expect(r.why, `${t.name} ${f.label} ${r.id}`).toBeUndefined();
				}
		const all = (who: string, ...labels: string[]) => labels.map((x) => String(value(who, x)));
		expect(all(H, l.level, l.ac, l.touch, l.flat, l.speed)).toEqual(['3', '18', '11', '17', '20']);
		expect(all(H, l.attack, l.grapple, l.initiative, l.penalty)).toEqual(['3', '6', '5', '-6']);
		expect(all(Q, l.level, l.ac, l.touch, l.flat, l.speed)).toEqual(['3', '13', '13', '10', '30']);
		expect(all(Q, l.attack, l.grapple, l.initiative, l.casts)).toEqual(['1', '0', '7', '3']);
		for (const who of [H, Q]) expect(all(who, l.points_left)).toEqual(['0']);
		const saves = (who: string) =>
			['fort', 'ref', 'will'].map((x) => row(who, l.saves, x).cells.v_total);
		expect([saves(H), saves(Q)]).toEqual([
			['5', '2', '2'],
			['2', '4', '4']
		]);
	});

	it('rolls a skill, a save and an ability, and tells everyone how it went', () => {
		const { roll, press, last, told, type, value } = game();
		roll('alice', H, l.skills, 's_roll', 'climb', 13);
		// Six ranks and 3 for strength, less 6 for the armour.
		expect(last(H)).toBe(`16 ${s.climb} · 13+3`);
		expect(told('bob')!.roll).toMatchObject({ faces: [[20, 13]], out: last(H) });
		type('alice', H, l.now, '-5');
		roll('alice', H, l.saves, 'v_roll', 'will', 4);
		expect(last(H)).toBe(`1 ${v.will} · 4−3`);
		expect(value(H, l.now)).toBe(0);
		roll('bob', Q, l.abilities, 'ab_roll', 'Dex', 20);
		expect(last(Q)).toBe(`23 ${w.abilities.Dex} · 20+3`);
		press('bob', Q, m.initiative, 2);
		expect(last(Q)).toBe(`9 ${l.initiative} · 2+7`);
		expect(() => roll('alice', H, l.skills, 's_roll', 'lock')).toThrow('conditions');
	});

	it('adds race, armour, class skills and skills that help', () => {
		const { row, type, send, id, fieldId, value } = game();
		const at = (who: string, key: string) => row(who, l.skills, key).cells;
		// An elf's 2, and 1 for wisdom.
		expect(at(Q, 'spot').s_total).toBe('3');
		// Six ranks, 3 for intelligence and 2 from arcana.
		expect(at(Q, 'spellcraft').s_total).toBe('11');
		expect(at(H, 'swim').s_total).toBe('-9');
		expect([at(H, 'climb'), at(H, 'spot')].map((x) => [x.s_class, x.s_most])).toEqual([
			['✓', '6'],
			['', '3']
		]);
		const cell = (key: string, column: string, text: string) =>
			send('alice', {
				t: 'cell',
				id: id(H),
				field: fieldId(H, l.skills),
				row: key,
				column,
				text
			} as never);
		cell('climb', 's_ranks', '4');
		cell('spot', 's_ranks', '1');
		expect(value(H, l.points_left)).toBe('0');
		type('alice', H, l.more_class, s.spot);
		expect(value(H, l.points_left)).toBe('1');
	});

	it('knows a threat, a miss and a critical hit', () => {
		const { roll, last, type, value, send, id, fieldId } = game();
		const swing = (n: number, key = 'longsword') => {
			roll('alice', H, l.weapons, 'w_go', key, n);
			return last(H);
		};
		const sword = book('weapons', 'longsword');
		expect(swing(18)).toBe(`25 ${sword} · 18+7`);
		expect(swing(19)).toBe(`26 ${sword} · 19+7${says.threat}`);
		expect(swing(20)).toContain(says.twenty);
		expect(swing(1)).toContain(says.one);
		// A bow goes by dexterity, and threatens on 20 alone.
		expect(swing(19, 'shortbow')).toBe(`23 ${book('weapons', 'shortbow')} · 19+4`);
		type('alice', H, l.extra, '1d6');
		roll('alice', H, l.weapons, 'w_hit', 'longsword', 5, 4);
		expect(last(H)).toBe(`12${says.damage}${sword}`);
		expect(value(H, l.extra)).toBe('');
		type('alice', H, l.extra, '1d6');
		roll('alice', H, l.weapons, 'w_crit', 'longsword', 5, 2, 4);
		expect(last(H)).toBe(`17${says.critical}${sword}`);
		roll('bob', Q, l.weapons, 'w_hit', 'longbow', 1);
		expect(last(Q)).toBe(`1${says.damage}${book('weapons', 'longbow')}`);
		// Weak arms take 1 off, held in two hands or not, and a hit always hurts.
		roll('bob', Q, l.weapons, 'w_hit', 'quarterstaff', 1);
		expect(last(Q)).toBe(`1${says.damage}${book('weapons', 'quarterstaff')}`);
		// Strength is nothing to a crossbow.
		roll('bob', Q, l.weapons, 'w_hit', 'longbow', 5);
		expect(last(Q)).toBe(`4${says.damage}${book('weapons', 'longbow')}`);
		const crossbow = book('weapons', 'light-crossbow');
		const cell = { field: fieldId(Q, l.weapons), row: 'longbow', column: 'w_name' };
		send('bob', { t: 'cell', id: id(Q), ...cell, text: crossbow } as never);
		roll('bob', Q, l.weapons, 'w_hit', 'longbow', 5);
		expect(last(Q)).toBe(`5${says.damage}${crossbow}`);
		type('bob', Q, l.extra, '10d6');
		roll('bob', Q, l.weapons, 'w_hit', 'longbow', 5, ...Array.from({ length: 10 }, () => 2));
		expect(last(Q)).toBe(`25${says.damage}${crossbow}`);
	});

	it('casts by level until the day is spent, and a rest brings it back', () => {
		const { roll, row, press, last, told, value } = game();
		const slot = (n: number) => value(Q, w.slot(n)) as Resource;
		expect([0, 1, 2, 3].map((n) => slot(n)?.max)).toEqual([4, 3, 2, 0]);
		const cells = (key: string) => row(Q, l.spells, key).cells;
		expect([cells('magic-missile').p_level, cells('web').p_dc]).toEqual(['1', '15']);
		roll('bob', Q, l.spells, 'p_cast', 'magic-missile');
		expect(last(Q)).toBe(`DC 14 · ${book('spells', 'magic-missile')}`);
		// The chat cuts a long text, and the GM needs the DC.
		expect(JSON.stringify(told('gina'))).toContain('DC 14');
		expect([slot(1).cur, cells('magic-missile').p_ready]).toEqual([2, 0]);
		roll('bob', Q, l.spells, 'p_cast', 'web');
		roll('bob', Q, l.spells, 'p_cast', 'scorching-ray');
		expect(slot(2).cur).toBe(0);
		expect(() => roll('bob', Q, l.spells, 'p_cast', 'web')).toThrow('conditions');
		press('bob', Q, m.rest);
		expect([0, 1, 2].map((n) => slot(n))).toEqual([
			{ cur: 4, max: 4 },
			{ cur: 3, max: 3 },
			{ cur: 2, max: 2 }
		]);
	});

	it('levels up: hit points, skill points, features', () => {
		const { roll, value, row, type, press } = game();
		roll('alice', H, l.classes, 'c_up', 'fighter', 4);
		expect(value(H, l.hp)).toEqual({ cur: 35, max: 35 });
		expect([value(H, l.level), value(H, l.points_left)]).toEqual(['4', '3']);
		const features = (who: string) =>
			(value(who, l.features) as ViewRow[]).map((r) => r.cells.e_name);
		expect(features(H).at(-1)).toBe(`${w.classes.fighter} 4`);
		roll('bob', Q, l.classes, 'c_up', 'wizard', 1);
		// Nothing is gained at a wizard's fourth.
		expect(features(Q).at(-1)).toBe(`${w.classes.wizard} 1`);
		expect(row(Q, l.classes, 'wizard').cells).toMatchObject({ c_attack: '2', c_will: '4' });
		type('bob', Q, l.hp, '-5');
		press('bob', Q, m.rest);
		expect(value(Q, l.hp)).toEqual({ cur: 13, max: 14 });
		expect((value(Q, w.slot(2)) as Resource).max).toBe(3);
	});

	it('starts a small hero from the template', () => {
		const { table, send, id, value, fieldId, row, roll } = game();
		const template = table.view('gina').templates!.find((x) => x.thing.name === w.blank)!;
		send('gina', { t: 'addFrom', parent: id(w.crypt), template: template.id, name: 'Nim' });
		send('gina', { t: 'owner', id: id('Nim'), owner: 'alice' });
		const set = (label: string, text: string) =>
			send('alice', { t: 'field', id: id('Nim'), field: fieldId('Nim', label), text });
		set(l.race, w.races.halfling[0]);
		const score = (key: string, text: string) =>
			send('alice', {
				t: 'cell',
				id: id('Nim'),
				field: fieldId('Nim', l.abilities),
				row: key,
				column: 'ab_score',
				text
			} as never);
		for (const [key, n] of Object.entries({ Str: 10, Dex: 16, Con: 12, Int: 14 }))
			score(key, String(n));
		const take = (label: string, key: string, from: string) => {
			const at = { id: id('Nim'), field: fieldId('Nim', label) };
			send('alice', { t: 'addRow', ...at, text: book(from, key) });
			return (value('Nim', label) as ViewRow[]).at(-1)!.id;
		};
		const rogue = take(l.classes, 'rogue', 'classes');
		roll('alice', 'Nim', l.classes, 'c_up', rogue);
		expect(value('Nim', l.hp)).toEqual({ cur: 7, max: 7 });
		// Eight and 2 for intelligence, four times.
		expect(value('Nim', l.points_left)).toBe('40');
		expect([l.ac, l.speed, l.grapple].map((x) => value('Nim', x))).toEqual(['15', '20', '-5']);
		expect(row('Nim', l.saves, 'ref').cells.v_total).toBe('7');
		expect(row('Nim', l.skills, 'hide').cells.s_total).toBe('8');
		const dagger = take(l.weapons, 'dagger', 'weapons');
		expect(row('Nim', l.weapons, dagger).cells).toMatchObject({ w_dice: '1d3', w_total: '0' });
		expect(String(value('Nim', l.loads))).toMatch(/^20 \/ 40 \/ 60/);
		expect((value('Nim', l.features) as Row[]).length).toBe(1);
	});

	it('lets players read the rulebook and change nothing in it', () => {
		const { find, send, id, table, field } = game();
		const spells = find('alice', w.book.spells, find('alice', w.book.name)!.id)!;
		expect((fieldOf(spells, w.book.spells)!.value as unknown as ViewRow[]).length).toBe(605);
		const own = { id: spells.id, field: field(w.book.spells, w.book.spells, 'alice').id };
		expect(() => send('alice', { t: 'addRow', ...own, text: 'x' })).toThrow();
		expect(() => send('alice', { t: 'take', id: spells.id } as never)).toThrow();
		const sent = JSON.stringify(table.view('alice'));
		for (const hidden of [...w.goblin.names, ...w.skeleton.names, w.master.name])
			expect(sent).not.toContain(hidden);
		expect(sent).toContain('OPEN GAME LICENSE Version 1.0a');
		send('gina', { t: 'seen', id: id(w.goblin.names[0]), who: 'all' });
		expect(find('alice', w.goblin.names[0])).toBeDefined();
	});

	it('rolls a monster only for the GM until it is seen', () => {
		const { press, told } = game();
		press('gina', w.goblin.names[0], w.attackWith(w.goblin.club), 12);
		expect(told('alice')).toBeUndefined();
		press('gina', w.goblin.names[0], m.initiative, 12);
		press('gina', w.skeleton.names[0], w.damageWith(w.skeleton.sword), 3);
		expect(JSON.stringify(told('gina'))).toContain('4');
	});

	/** What the rulebook calls something. */
	function book(key: string, id: string): string {
		const inside = SYSTEMS[file].room.holds!.find((t) => t.name === w.book.name)!.holds!;
		const at = inside.find((t) => t.id === `rule_${key}`)!;
		const rows = (at.fields as { value: Row[] }[])[0].value;
		return String(Object.values(rows.find((r) => r.id === id)!.cells)[0]);
	}
});
