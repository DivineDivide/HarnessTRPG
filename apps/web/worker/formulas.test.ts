import { describe, expect, it } from 'vitest';
import { fieldOf, type FieldData } from './fields';
import { hereFor } from './here';
import { typing } from './live/typing';
import { namesIn } from './names';
import type { ClientMessage, ViewField, ViewThing } from './protocol';
import { read } from './say';
import { signed } from './sheet';
import { readSystem, writeSystem } from './system';
import { readEntry, Table } from './table';
import { handlers } from './topics';
import type { Step, Viewer } from './tree';

/**
 * Gina's table. Alice's sheet and Bob's lie open, their Backpacks closed; the Cultist, whose
 * HP is 4815162, is hidden. All that anyone is ever sent is kept, to look for what shouldn't be there.
 */
function game() {
	const bag = (gold: number) => ({ kind: 'backpack', name: 'Backpack', fields: { Gold: gold } });
	const file = {
		format: 2,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'Crypt',
			fields: { Dawn: 6 },
			holds: [
				{ kind: 'character', name: 'Alice', fields: { Might: 2, HP: [8, 9] }, holds: [bag(73)] },
				{ kind: 'character', name: 'Bob', fields: { Might: 3, HP: [5, 9] }, holds: [bag(11)] },
				{ kind: 'character', name: 'Cultist', seen: 'gm', fields: { HP: 4815162 } },
				{ kind: 'item', name: 'Rope', fields: { Weight: 4 } }
			]
		}
	};
	const table = Table.create(file, { id: 'gina', name: 'Gina' });
	table.roller = () => 1;
	table.join('alice', 'Alice');
	table.join('bob', 'Bob');
	table.settle();
	const sent: Record<string, string> = { gina: '', alice: '', bob: '' };
	const steps: Record<string, Step[]> = {};
	const look = () => {
		for (const p of Object.keys(sent)) sent[p] += JSON.stringify(table.view(p));
	};
	const send = (as: string, m: ClientMessage) => {
		try {
			const { log } = table.handle(as, m);
			const { step } = table.changes();
			if (step.done.length) (steps[as] ??= []).push(JSON.parse(JSON.stringify(step)));
			table.settle();
			for (const p of Object.keys(sent)) {
				const words = log && readEntry(log, p);
				if (words) sent[p] += `\n${read(words)}\n`;
			}
		} catch (e) {
			table.rollback();
			throw e;
		} finally {
			look();
		}
	};
	const thing = (as: string, name: string): ViewThing =>
		table.view(as).things.find((t) => t.name === name)!;
	const id = (name: string, inside?: string) => {
		const all = table.view('gina').things;
		const holder = inside && all.find((t) => t.name === inside)!.id;
		return all.find((t) => t.name === name && (!holder || t.parent === holder))!.id;
	};
	const at = (on: string, label: string) => ({
		id: on,
		field: table.tree.get(on).fields.find((f) => f.label === label)!.id
	});
	/** A field as it is sent to someone, by its thing's name or id. */
	const field = (as: string, on: string, label: string): ViewField | undefined => {
		const t = table.view(as).things.find((t) => t.id === on || t.name === on);
		return t && fieldOf(t, label);
	};
	const add = (as: string, on: string, label: string, text: string) =>
		send(as, { t: 'addField', id: table.tree.find(on) ? on : id(on), label, text });
	const undo = (as: string, step: Step) => {
		try {
			return table.takeBack(as, step, false);
		} finally {
			table.settle();
			look();
		}
	};
	send('gina', { t: 'owner', id: id('Alice'), owner: 'alice' });
	send('gina', { t: 'owner', id: id('Bob'), owner: 'bob' });
	const cultist = `@{${id('Cultist')}!${at(id('Cultist'), 'HP').field}}`;
	return { table, send, thing, id, at, field, add, undo, steps, sent, cultist };
}

describe('a formula field', () => {
	it('works itself out, follows what it reads, and is stored without its answer', () => {
		const { table, add, field, id, at, send } = game();
		add('bob', 'Bob', 'Defense', '=10+Might');
		add('gina', 'Rope', 'Total', '= Bob!Defense * 2 + Rope!Weight');
		expect(field('alice', 'Bob', 'Defense')).toMatchObject({ kind: 'formula', value: '13' });
		expect(field('alice', 'Rope', 'Total')!.value).toBe('30');
		send('bob', { t: 'field', ...at(id('Bob'), 'Might'), text: '5' });
		expect(field('alice', 'Bob', 'Defense')!.value).toBe('15');
		expect(field('alice', 'Rope', 'Total')!.value).toBe('34');
		expect(fieldOf(table.tree.get(id('Bob')), 'Defense')!.value).toBe('');
	});

	it('keeps what it names when that is renamed', () => {
		const { add, field, id, send } = game();
		add('gina', 'Rope', 'Total', '=Bob!Might');
		send('gina', { t: 'rename', id: id('Bob'), name: 'Rob' });
		expect(field('gina', 'Rope', 'Total')!.value).toBe('3');
	});

	it('shows Excel’s codes, each with a reason', () => {
		const { add, field } = game();
		const codes = {
			'=1/0': '#DIV/0!',
			'=Mihgt': '#NAME?',
			'="a"+1': '#VALUE!',
			'=IFS(FALSE,1)': '#N/A',
			'=10^999': '#NUM!',
			'=Nobody!HP': '#REF!',
			'=F6': '#CYCLE!'
		};
		Object.entries(codes).forEach(([text, code], i) => {
			add('gina', 'Rope', `F${i}`, text);
			expect(field('bob', 'Rope', `F${i}`)).toMatchObject({ value: code });
			expect(field('bob', 'Rope', `F${i}`)!.why).toBeTruthy();
		});
	});

	it('refuses what cannot be read, and dice, saying why', () => {
		const { add } = game();
		expect(() => add('bob', 'Bob', 'X', '=1+')).toThrow('ends too early');
		expect(() => add('bob', 'Bob', 'X', '=1d6')).toThrow('only a Move rolls dice');
		expect(() => add('bob', 'Bob', 'X', `=${'('.repeat(8000)}1`)).toThrow('too deep');
		expect(() => add('bob', 'Bob', 'X', `=1${'+1'.repeat(5000)}`)).toThrow('longer than 8192');
	});

	it('goes into dice text by name', () => {
		const { add, id, send, sent } = game();
		add('bob', 'Bob', 'Defense', '=10+Might');
		add('bob', 'Bob', 'Broken', '=1/0');
		send('bob', { t: 'roll', text: '1d1+{defense}', from: id('Bob') });
		expect(sent.bob).toMatch(/\(1D1\+13\).* 14/);
		expect(() => send('bob', { t: 'roll', text: '1d6+{Broken}' })).toThrow('no answer: #DIV/0!');
	});

	it('tells things of one name apart, and keeps the one that was picked', () => {
		const { table, add, field, id, send } = game();
		send('gina', { t: 'open', id: id('Backpack', 'Bob'), who: ['alice'] });
		const { things } = table.view('alice');
		const of = [...new Set(namesIn(things, id('Alice')).map((n) => n.of))];
		expect(of).toEqual(
			expect.arrayContaining(['Backpack (Alice)', 'Backpack (Bob)', 'Alice', undefined])
		);
		add('alice', 'Alice', 'Theirs', '=[Backpack (Bob)]!Gold');
		expect(field('alice', 'Alice', 'Theirs')!.value).toBe('11');
		expect(() => add('alice', 'Alice', 'Which', '=Backpack!Gold')).toThrow('2 things are called');
	});

	it('gives the same for a long chain wherever it starts, and an end to a longer one', () => {
		const { table, field, id } = game();
		const rope = table.tree.edit(table.tree.get(id('Rope')));
		const step = (i: number, last: number) => ({
			id: `s${i}`,
			label: `S${i}`,
			kind: 'formula' as const,
			value: '',
			formula: i < last ? `@s${i + 1}+1` : '1'
		});
		rope.fields = Array.from({ length: 200 }, (_, i) => step(i, 199));
		table.settle();
		expect(field('gina', 'Rope', 'S0')!.value).toBe('200');
		table.tree.edit(table.tree.get(id('Rope'))).fields = [
			...Array.from({ length: 2000 }, (_, i) => step(i, 1999)),
			{ ...step(5000, 5000), label: 'Deep', formula: `${'-'.repeat(60_000)}1` }
		];
		table.settle();
		expect(field('gina', 'Rope', 'S0')!.value).toBe('#NUM!');
		expect(field('gina', 'Rope', 'S1999')!.value).toBe('1');
		expect(field('gina', 'Rope', 'Deep')!.value).toBe('#NUM!');
	});
});

describe('what a formula may read', () => {
	it('gives a player #REF! for what they may not see, typed by name or by id', () => {
		const { add, field, sent, cultist, id } = game();
		add('bob', 'Bob', 'Guess', '=Cultist!HP');
		add('bob', 'Bob', 'Nobody', '=Nobody!HP');
		add('bob', 'Bob', 'ById', `=${cultist}`);
		add('bob', 'Bob', 'NoId', '=@{abcdefghij!klmnopqrst}');
		const [guess, nobody, byId, noId] = ['Guess', 'Nobody', 'ById', 'NoId'].map((l) =>
			field('bob', 'Bob', l)!
		);
		expect(guess).toMatchObject({ value: '#REF!', formula: 'Cultist!HP' });
		expect([nobody.value, nobody.why]).toEqual([guess.value, guess.why]);
		// An id that is there and one that isn't come back the same.
		expect([byId.value, byId.why, byId.formula]).toEqual([noId.value, noId.why, noId.formula]);
		expect(byId.formula).toBe('#REF!');
		expect(sent.bob).not.toContain(id('Cultist'));
		expect(sent.bob).not.toContain('4815162');
	});

	it('gives the reader of a GM’s formula its answer and nothing else', () => {
		const { add, field, sent, id, at } = game();
		add('gina', 'Bob', 'Omen', '=Cultist!HP*2');
		add('gina', 'Bob', 'Hint', '=IF(Cultist!HP>5,"The cultist waits","")&" "&IF(Might>9,"x","y")');
		expect(field('bob', 'Bob', 'Omen')).toMatchObject({ value: '9630324', formula: '#REF!*2' });
		expect(field('bob', 'Bob', 'Hint')!.formula).toMatch(
			/^IF\(#REF!>5,#REF!,""\)&" "&IF\(@\w+>9,"x","y"\)$/
		);
		add('gina', 'Bob', 'Later', '=[The Ghoul]!HP');
		expect(field('bob', 'Bob', 'Later')!.formula).toBe('#REF!');
		expect(field('gina', 'Bob', 'Omen')!.formula).toContain(id('Cultist'));
		// Alice may look at Bob's sheet, and not change it: she learns no formula at all.
		expect(field('alice', 'Bob', 'Omen')).toEqual({
			id: at(id('Bob'), 'Omen').field,
			label: 'Omen',
			kind: 'formula',
			value: '9630324'
		});
		for (const p of ['alice', 'bob']) {
			expect(sent[p]).not.toContain(id('Cultist'));
			expect(sent[p]).not.toContain(at(id('Cultist'), 'HP').field);
			expect(sent[p]).not.toContain('4815162');
		}
		// Only the answer says it, as the GM wrote it to.
		expect(sent.bob.replaceAll('The cultist waits y', '')).not.toMatch(/cultist/i);
	});

	it('turns an answer into #REF! once the GM hides what it read, and back', () => {
		const { add, field, id, send } = game();
		send('gina', { t: 'seen', id: id('Cultist'), who: ['bob'] });
		add('bob', 'Bob', 'Foe', '=Cultist!HP');
		expect(field('bob', 'Bob', 'Foe')!.value).toBe('4815162');
		send('gina', { t: 'seen', id: id('Cultist'), who: [] });
		for (const p of ['bob', 'alice', 'gina']) expect(field(p, 'Bob', 'Foe')!.value).toBe('#REF!');
		expect(field('bob', 'Bob', 'Foe')!.formula).toBe('#REF!');
		send('gina', { t: 'seen', id: id('Cultist'), who: 'all' });
		send('gina', { t: 'open', id: id('Cultist'), who: [] });
		expect(field('bob', 'Bob', 'Foe')!.value).toBe('#REF!');
		send('gina', { t: 'open', id: id('Cultist'), who: 'all' });
		expect(field('bob', 'Bob', 'Foe')!.value).toBe('4815162');
	});

	it('lets a player show what is theirs, and each step reads by its own writer', () => {
		const { add, field } = game();
		add('alice', 'Alice', 'Purse', '=[Backpack]!Gold');
		expect(field('bob', 'Alice', 'Purse')!.value).toBe('73');
		add('bob', 'Bob', 'Hers', '=Alice!Purse+1');
		expect(field('bob', 'Bob', 'Hers')!.value).toBe('74');
		// The GM's formula reads Bob's, which still reads only as Bob.
		add('bob', 'Bob', 'Peek', '=Cultist!HP');
		add('gina', 'Bob', 'Both', '=IFERROR(Peek,"no")&Cultist!HP');
		expect(field('bob', 'Bob', 'Both')!.value).toBe('no4815162');
	});

	it('reads nothing more for having been given away', () => {
		const { add, field, id, at, send, table } = game();
		const gold = `@{${id('Backpack', 'Alice')}!${at(id('Backpack', 'Alice'), 'Gold').field}}`;
		send('bob', { t: 'move', id: id('Rope'), to: id('Bob') });
		add('bob', 'Rope', 'Spy', `=${gold}`);
		add('bob', 'Rope', 'Mine', '=Backpack!Gold');
		expect(field('bob', 'Rope', 'Mine')!.value).toBe('11');
		send('bob', { t: 'move', id: id('Rope'), to: id('Alice') });
		expect(table.tree.ownerOf(table.tree.get(id('Rope')))).toBe('alice');
		expect(field('bob', 'Rope', 'Spy')!.value).toBe('#REF!');
		// Alice, whose it is now, may not look into Bob's Backpack either.
		expect(field('alice', 'Rope', 'Mine')!.value).toBe('#REF!');
		// Nor in the GM's own hands, who may read everything.
		send('alice', { t: 'owner', id: id('Rope'), owner: 'gina' });
		expect(field('bob', 'Rope', 'Spy')!.value).toBe('#REF!');
	});

	it('lets no undo put the GM’s name to a player’s words', () => {
		const { add, at, id, send, undo, steps, table, cultist } = game();
		add('gina', 'Bob', 'Omen', '=Might');
		const on = { ...at(id('Bob'), 'Omen'), part: 'formula' as const };
		send('bob', { t: 'formula', ...on, text: '1' });
		send('bob', { t: 'formula', ...on, text: cultist });
		const [first, second] = steps.bob.slice(-2);
		const now = () => fieldOf(table.tree.get(id('Bob')), 'Omen')!.formula!;
		expect(undo('bob', first)).toBe(false);
		expect(signed(now()).by).toBe('bob');
		undo('bob', second);
		expect(signed(now())).toEqual({ by: 'bob', text: '1' });
		undo('bob', first);
		expect(signed(now()).by).toBe('GM');
	});

	it('makes a formula inside any message the sender’s, whoever it says wrote it', () => {
		const { field, id, send, cultist } = game();
		// Stands for a handler that takes fields whole, as pasting them does.
		const whole = (table: Table, v: Viewer, m: { fields: FieldData[] }) => {
			table.tree.edit(table.edited(v, id('Bob'))).fields.push(...m.fields);
			return {};
		};
		Object.assign(handlers, { whole });
		const paste = (as: string, label: string, by: string) =>
			send(as, {
				t: 'whole',
				fields: [
					{ id: label, label, kind: 'formula', value: '', formula: by + cultist },
					{ id: `${label}2`, label: `${label}2`, kind: 'text', value: '', showIf: by + cultist }
				]
			} as never);
		try {
			for (const by of ['{GM}', '{GM}{GM}', '{gina}', '{}', '']) paste('bob', `B${by.length}`, by);
			paste('gina', 'G', '{bob}');
			expect(() => paste('bob', 'Long', 'x'.repeat(8192))).toThrow(/at most 8192/);
		} finally {
			delete (handlers as Record<string, unknown>).whole;
		}
		for (const n of [0, 2, 4, 6, 8]) {
			expect(field('bob', 'Bob', `B${n}`)!.value).not.toMatch(/4815162/);
			expect(field('gina', 'Bob', `B${n}`)!.value).not.toMatch(/4815162/);
			expect(field('bob', 'Bob', `B${n}2`)!.offWhy).toBeTruthy();
		}
		expect(field('bob', 'Bob', 'G')!.value).toBe('4815162');
	});

	it('reads by the rights of whoever pastes it, and with a template follows the new one', () => {
		const { add, at, field, id, send, cultist, table } = game();
		const place = { tab: 'main', box: { x: 0, y: 0, w: 64, h: 48 } };
		const tab = () => table.tree.get(id('Bob')).tabs?.[0].id ?? 'main';
		const paste = (as: string, label: string, formula: string) =>
			send(as, {
				t: 'addFields',
				id: id('Bob'),
				fields: [{ ...place, tab: tab(), id: label, label, kind: 'formula', value: '', formula }]
			});
		paste('bob', 'Mine', `{GM}${cultist}`);
		paste('gina', 'Hers', cultist);
		expect(field('bob', 'Bob', 'Mine')!.value).toMatch(/#REF!/);
		expect(field('bob', 'Bob', 'Hers')!.value).toBe('4815162');

		add('bob', 'Bob', 'Defense', '=10+Might');
		send('gina', { t: 'keepTemplate', id: id('Bob'), name: 'Hero' });
		const { templates } = table.view('gina');
		expect(JSON.stringify(templates)).not.toMatch(/\{bob\}/);
		send('gina', { t: 'addFrom', parent: id('Crypt'), template: templates![0].id });
		const made = id('New character');
		send('gina', { t: 'field', ...at(made, 'Might'), text: '7' });
		expect(field('gina', made, 'Defense')!.value).toBe('17');
		expect(field('gina', 'Bob', 'Defense')!.value).toBe('13');
	});

	it('tells nobody by typing where a formula or a hidden field is', () => {
		const { add, id, at, send, table } = game();
		send('gina', { t: 'addField', id: id('Bob'), label: 'Curse', text: '3' });
		const curse = at(id('Bob'), 'Curse');
		send('gina', { t: 'formula', ...curse, part: 'showIf', text: 'Dawn>9' });
		add('gina', 'Bob', 'Omen', '=Cultist!HP');
		const hears = (field: string, who: string) =>
			typing.typing(table, table.viewer('gina'), { id: id('Bob'), field, text: 'Cultist' })?.(
				table.viewer(who)
			);
		expect(hears(curse.field, 'alice')).toBe(false);
		expect(hears(curse.field, 'bob')).toBe(true);
		expect(hears(at(id('Bob'), 'Omen').field, 'bob')).toBeUndefined();
		const seat = { open: [], field: curse };
		const here = (who: string) => hereFor(table, table.viewer(who), [['gina', seat]]).here[0];
		expect(here('alice').field).toBeUndefined();
		expect(here('bob').field).toEqual(curse);
	});
});

describe('shown if', () => {
	const set = (g: ReturnType<typeof game>, as: string, label: string, text: string) =>
		g.send(as, { t: 'formula', ...g.at(g.id('Bob'), label), part: 'showIf', text });

	it('sends a field only while its condition holds, but to whoever may change it', () => {
		const g = game();
		g.add('bob', 'Bob', 'Dying', '7');
		set(g, 'bob', 'Dying', '=HP<1');
		expect(g.field('bob', 'Bob', 'Dying')).toMatchObject({ off: true, value: 7 });
		expect(g.field('alice', 'Bob', 'Dying')).toBeUndefined();
		g.send('bob', { t: 'field', ...g.at(g.id('Bob'), 'HP'), text: '0' });
		expect(g.field('alice', 'Bob', 'Dying')).toMatchObject({ value: 7 });
		expect(g.field('alice', 'Bob', 'Dying')).not.toHaveProperty('showIf');
		expect(g.field('bob', 'Bob', 'Dying')).not.toHaveProperty('off');
		set(g, 'bob', 'Dying', '');
		expect(g.field('bob', 'Bob', 'Dying')).not.toHaveProperty('showIf');
	});

	it('keeps a field whose condition is broken from others, and says so to its owner', () => {
		const g = game();
		g.add('bob', 'Bob', 'Dying', '7');
		set(g, 'bob', 'Dying', '=Mihgt');
		expect(g.field('alice', 'Bob', 'Dying')).toBeUndefined();
		expect(g.field('bob', 'Bob', 'Dying')).toMatchObject({ off: true, offWhy: /name/ });
	});

	it('lets a hidden field out by no other way: the log, dice, a formula or a picture', () => {
		const g = game();
		g.add('gina', 'Bob', 'Curse', '1');
		const curse = g.at(g.id('Bob'), 'Curse');
		set(g, 'gina', 'Curse', '=Crypt!Dawn>9');
		g.sent.alice = '';
		g.send('gina', { t: 'field', ...curse, text: '666' });
		g.add('alice', 'Alice', 'Peek', `=@{${g.id('Bob')}!${curse.field}}`);
		expect(g.field('alice', 'Alice', 'Peek')).toMatchObject({ value: '#REF!', formula: '#REF!' });
		expect(() => g.send('alice', { t: 'roll', text: '1d6+{Curse}', from: g.id('Bob') })).toThrow(
			'No field Curse'
		);
		g.send('gina', { t: 'fieldKind', ...curse, kind: 'text' });
		g.send('gina', { t: 'renameField', ...curse, text: 'Curse of 666' });
		g.send('gina', { t: 'removeField', ...curse });
		expect(g.sent.alice).not.toMatch(/Curse|666/);
		g.add('gina', 'Bob', 'Picture', 'https://example.org/mask.png');
		set(g, 'gina', 'Picture', '=Crypt!Dawn>9');
		expect(g.thing('alice', 'Bob').picture).toBeUndefined();
	});

	it('says nothing of the moment a field comes to light, or leaves it, but what is seen', () => {
		const g = game();
		g.add('gina', 'Bob', 'Curse', '1');
		set(g, 'gina', 'Curse', '=Curse>5');
		g.sent.alice = '';
		g.send('gina', { t: 'field', ...g.at(g.id('Bob'), 'Curse'), text: '8' });
		expect(g.field('alice', 'Bob', 'Curse')!.value).toBe(8);
		expect(g.sent.alice).not.toContain('1 → 8');
		g.send('gina', { t: 'field', ...g.at(g.id('Bob'), 'Curse'), text: '2' });
		expect(g.sent.alice).not.toContain('8 → 2');
	});

	it('ends when two conditions wait for each other', () => {
		const g = game();
		const [a, b] = [g.id('Alice'), g.id('Bob')];
		g.add('gina', a, 'A', '1');
		g.add('gina', b, 'B', '1');
		g.send('alice', { t: 'formula', ...g.at(a, 'A'), part: 'showIf', text: '=Bob!B=1' });
		g.send('bob', { t: 'formula', ...g.at(b, 'B'), part: 'showIf', text: '=Alice!A=1' });
		expect(g.field('alice', b, 'B')).toBeUndefined();
		expect(g.field('bob', a, 'A')).toBeUndefined();
	});
});

describe('a choice from a formula', () => {
	it('narrows with another choice, and offers only whoever may choose', () => {
		const { table, add, field, id, at, send } = game();
		add('bob', 'Bob', 'Class', 'Mage');
		add('bob', 'Bob', 'Skill', '');
		table.tree.edit(table.tree.get(id('Bob'))).fields.at(-1)!.kind = 'choice';
		table.settle();
		const skill = { ...at(id('Bob'), 'Skill'), part: 'formula' as const };
		send('bob', { t: 'formula', ...skill, text: '=IF(Class="Mage","Fire, Ice","Sword, Bow")' });
		expect(field('bob', 'Bob', 'Skill')!.options).toEqual(['Fire', 'Ice']);
		send('bob', { t: 'field', ...at(id('Bob'), 'Class'), text: 'Knight' });
		expect(field('bob', 'Bob', 'Skill')!.options).toEqual(['Sword', 'Bow']);
		expect(field('alice', 'Bob', 'Skill')).not.toHaveProperty('options');
		send('bob', { t: 'formula', ...skill, text: '=Cultist!HP' });
		expect(field('bob', 'Bob', 'Skill')).toMatchObject({ options: [], why: /read/ });
		expect(() =>
			send('bob', { t: 'formula', ...at(id('Bob'), 'Might'), part: 'formula', text: '=1' })
		).toThrow('Might takes no formula');
	});
});

describe('a copy, and a file', () => {
	it('points a copy’s formulas at the copy, at what was copied with it, and outside as before', () => {
		const { table, add, field, id, at, send } = game();
		add('gina', 'Bob', 'Self', '=Bob!Might+Might');
		add('gina', 'Bob', 'Inside', '=[Backpack (Bob)]!Gold');
		add('gina', 'Bob', 'Outside', '=Rope!Weight');
		send('gina', { t: 'copy', id: id('Bob') });
		const twin = table.view('gina').things.filter((t) => t.name === 'Bob')[1].id;
		const pack = table.view('gina').things.find((t) => t.parent === twin)!.id;
		send('gina', { t: 'field', ...at(twin, 'Might'), text: '20' });
		send('gina', { t: 'field', ...at(pack, 'Gold'), text: '99' });
		send('gina', { t: 'field', ...at(id('Rope'), 'Weight'), text: '5' });
		const answers = (on: string) =>
			['Self', 'Inside', 'Outside'].map((l) => field('gina', on, l)!.value);
		expect(answers(twin)).toEqual(['40', '99', '5']);
		expect(answers(id('Bob'))).toEqual(['6', '11', '5']);
	});

	it('writes a table to a file with no person’s name, and reads it with the same answers', () => {
		const { table, add, at, id, send } = game();
		add('gina', 'Bob', 'Omen', '=Cultist!HP');
		add('bob', 'Bob', 'Defense', '=10+Might');
		send('bob', { t: 'formula', ...at(id('Bob'), 'HP'), part: 'showIf', text: '1' });
		const file = JSON.parse(JSON.stringify(writeSystem(table.tree, 'DiceBot')));
		expect(JSON.stringify(file)).not.toContain('{bob}');
		// Written by hand and with nobody's name, it reads at least the hidden thing it is on.
		const cultist = file.room.holds.find((t: { name: string }) => t.name === 'Cultist');
		cultist.fields.push({
			label: 'Twice',
			kind: 'formula',
			formula: `@{${cultist.id}!${cultist.fields[0].id}}*2`
		});
		const { tree } = readSystem(file);
		const again = new Table({ ...table.about, root: tree.rootId }, tree.all());
		const bob = again.view('gina').things.find((t) => t.name === 'Bob')!;
		expect(['Omen', 'Defense'].map((l) => fieldOf(bob, l)!.value)).toEqual(['4815162', '13']);
		const foe = again.view('gina').things.find((t) => t.name === 'Cultist')!;
		expect(fieldOf(foe, 'Twice')!.value).toBe('9630324');
	});
});
