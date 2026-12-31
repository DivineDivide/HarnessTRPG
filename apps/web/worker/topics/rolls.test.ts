import { describe, expect, it } from 'vitest';
import type { ClientMessage, LogEntry } from '../protocol';
import { read, type Words } from '../say';
import { Table } from '../table';

const FATES = Array(4).fill('MID("-o+",1dF+2,1)').join('&');
const FACE = (n: number) => `(MID(@omens,${n},1)="+")-(MID(@omens,${n},1)="-")`;
const hears = (id: string, move: string, ...then: string[]) => ({
	...{ id, when: { press: `${move}!` }, then: then.map((l) => `{GM}${l}`) }
});

/**
 * Bob's Wren reads omens: Cast throws four Fate dice into a text, whose sum a formula reads; Nudge
 * turns one of them; Boon only switches. Alice sees all of Wren, and nothing of the Ghost.
 */
function game(faces: number[], result: string | null = '{Sum}') {
	const write = '@omens = LEFT(@omens,4)&IF(@boons=0,""," adjust "&@boons)&" = "&@sum';
	const room = {
		kind: 'room',
		name: 'R',
		holds: [
			{
				id: 'wren',
				kind: 'character',
				name: 'Wren',
				open: 'all',
				fields: [
					{
						...{ id: 'omens', label: 'Omens', kind: 'text', value: 'oooo = 0' },
						rules: [
							hears('a', 'cast', `@omens = ${FATES}`, write),
							hears('b', 'nudge', '@omens = "+"&MID(@omens,2,3)', write)
						]
					},
					{
						...{ id: 'boons', label: 'Boons', kind: 'number', value: 0 },
						rules: [hears('c', 'boon', '@boons = 1-@boons')]
					},
					{
						...{ id: 'sum', label: 'Sum', kind: 'formula' },
						formula: `{GM}${[1, 2, 3, 4].map(FACE).join('+')}+@boons`
					},
					{ id: 'grit', label: 'Grit', kind: 'number', value: 4815162, showIf: '{GM}1=2' },
					{
						...{ id: 'hp', label: 'HP', kind: 'resource', value: { cur: 8, max: 9 } },
						rules: [
							hears('d', 'burn', '@hp -= 1d4'),
							hears('e', 'curse', '@hp -= @{ghost!doom}+1d4')
						]
					}
				],
				holds: [
					{
						...{ id: 'cast', kind: 'move', name: 'Cast' },
						fields: { Dice: '', ...(result !== null && { Result: result }) }
					},
					{ id: 'nudge', kind: 'move', name: 'Nudge', fields: { Dice: '' } },
					{ id: 'boon', kind: 'move', name: 'Boon', fields: { Dice: '' } },
					{ id: 'burn', kind: 'move', name: 'Burn', fields: { Dice: '', Result: '{Grit}' } },
					{ id: 'strike', kind: 'move', name: 'Strike', fields: { Dice: '1d20+{Boons}' } }
				]
			},
			{
				...{
					id: 'ghost',
					kind: 'character',
					name: 'Ghost',
					seen: 'gm',
					fields: [{ id: 'doom', label: 'Doom', kind: 'number', value: 1 }]
				},
				holds: [{ id: 'curse', kind: 'move', name: 'Curse', fields: { Dice: '' } }]
			}
		]
	};
	const table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	const named = (name: string) => table.tree.all().find((t) => t.name === name)!;
	table.tree.edit(named('Wren')).owner = 'bob';
	table.settle();
	table.roller = () => faces.shift()!;
	const send = (as: string, m: object) => {
		const { log } = table.handle(as, m as ClientMessage);
		table.settle();
		const line = (p: string): LogEntry | undefined =>
			log && table.linesFor(p, [{ ...log, at: 1 }])[0];
		return { gina: line('gina'), alice: line('alice'), bob: line('bob') };
	};
	const value = (label: string) =>
		table
			.view('gina')
			.things.find((t) => t.name === 'Wren')!
			.fields.find((f) => f.label === label)!.value;
	const press = (name: string, as = 'bob') => send(as, { t: 'press', id: named(name).id });
	return { send, value, press };
}
const said = (all: Words[] | undefined) => all?.map((w) => read(w));
const FACES = [-1, 0, 0, 1].map((f) => ['F', f]);

describe('a button whose rule rolls', () => {
	it('is a roll, with its dice and the result its Move names', () => {
		const { press, value } = game([1, 2, 2, 3]);
		const { alice } = press('Cast');
		expect(value('Omens')).toBe('-oo+ = 0');
		expect(alice).toMatchObject({ kind: 'dice', by: 'bob', roll: { faces: FACES, out: '0' } });
		expect(said(alice!.roll!.title)).toEqual(['Cast', 'Wren']);
		// The text its dice are written into is what is drawn, so it isn't told twice.
		expect(alice!.roll).not.toHaveProperty('did');
		expect(read(alice!.text)).toBe('Cast · Wren: Omens "oooo = 0" → "-oo+ = 0" (1dF=-1, 0, 0, 1)');
	});

	it('shows beside Fate dice what was added to them', () => {
		const { press } = game([3, 3, 2, 2]);
		expect(press('Boon').alice).not.toHaveProperty('kind');
		expect(press('Cast').alice!.roll).toMatchObject({ out: '+3', plus: 1 });
	});

	it('without a result shows the one text it wrote', () => {
		const { press } = game([1, 2, 2, 3], null);
		const { alice } = press('Cast');
		expect(alice!.roll).toMatchObject({ faces: FACES, out: '-oo+ = 0' });
		expect(alice!.roll).not.toHaveProperty('plus');
	});

	it('is told though nothing came out different', () => {
		const { press } = game([2, 2, 2, 2]);
		const { alice } = press('Cast');
		expect(alice).toMatchObject({ kind: 'dice', roll: { out: '0' } });
		expect(read(alice!.text)).toBe('Cast: 0');
	});

	it('leaves a press that rolls nothing an action, and what it turns still works', () => {
		const { press, value } = game([1, 2, 2, 3]);
		press('Cast');
		const { alice } = press('Nudge');
		expect(value('Omens')).toBe('+oo+ = 2');
		expect(value('Sum')).toBe('2');
		expect(alice).not.toHaveProperty('kind');
		expect(alice).not.toHaveProperty('roll');
	});

	it('tells what else it changed, beside the dice', () => {
		const { press } = game([3]);
		const { alice } = press('Burn');
		expect(alice!.roll).toMatchObject({ faces: [[4, 3]] });
		expect(said(alice!.roll!.did)).toEqual(['Wren: HP 8/9 → 5/9']);
	});

	it('is a change alone to whoever may not know of its dice', () => {
		const { press } = game([3]);
		const { gina, alice, bob } = press('Curse', 'gina');
		expect(gina).toMatchObject({ kind: 'dice', roll: { faces: [[4, 3]] } });
		for (const line of [alice, bob]) {
			expect(line).not.toHaveProperty('kind');
			expect(read(line!.text)).toBe('Wren: HP 8/9 → 4/9');
			expect(JSON.stringify(line)).not.toMatch(/curse|ghost|doom|faces/i);
		}
	});
});

describe('a Move’s dice', () => {
	it('are drawn, with whose it is and what its rules did', () => {
		const { alice } = game([17]).press('Strike');
		expect(alice!.roll).toMatchObject({ ask: '1d20+0', faces: [[20, 17]], out: '17' });
		expect(said(alice!.roll!.title)).toEqual(['Strike', 'Wren']);
	});

	it('typed by hand are drawn, Fate dice too, and nobody else’s secret is', () => {
		const { send } = game([3, 3, 2, 1, 5]);
		const typed = send('alice', { t: 'say', text: '4dF+2' });
		expect(typed.bob!.roll).toMatchObject({ ask: '4dF+2', plus: 2, out: '+3' });
		const { gina, alice, bob } = send('alice', { t: 'say', text: '.rh 1d6' });
		expect(gina!.roll).toMatchObject({ faces: [[6, 5]], secret: true });
		expect(alice!.roll).toEqual(gina!.roll);
		expect(bob).toMatchObject({ kind: 'dice', roll: { hidden: true, faces: [] } });
		expect(JSON.stringify(bob)).not.toMatch(/1d6|5/i);
	});
});

describe('a Move’s result', () => {
	it('is kept from whoever is not shown a field it names', () => {
		const { bob, alice } = game([3]).press('Burn');
		expect(bob!.roll).toMatchObject({ out: '4815162' });
		expect(alice!.roll).toMatchObject({ out: '3' });
		expect(JSON.stringify(alice)).not.toContain('4815162');
	});

	it('refuses the press when nothing here has that name', () => {
		expect(() => game([1, 2, 2, 3], '{Summ}').press('Cast')).toThrow('No field Summ.');
	});
});
