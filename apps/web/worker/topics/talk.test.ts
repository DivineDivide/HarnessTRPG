import { describe, expect, it } from 'vitest';
import type { ClientMessage, LogEntry } from '../protocol';
import { read } from '../say';
import { Table } from '../table';

/** Mira is Alice's and hidden from Bob, Bo is Bob's, and the Ghost and the Hermit are the GM's. */
function game(faces: number[] = []) {
	const who = (name: string, more = {}) => ({ kind: 'character', name, ...more });
	const holds = [
		who('Mira', { fields: { Luck: 42 } }),
		who('Bo'),
		who('Ghost', { seen: 'gm' }),
		who('Hermit'),
		{ kind: 'item', name: 'Rope' }
	];
	const file = { format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'R', holds } };
	const table = Table.create(file, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	const id = (name: string) => table.tree.all().find((t) => t.name === name)!.id;
	Object.assign(table.tree.edit(table.tree.get(id('Mira'))), { owner: 'alice', seen: ['alice'] });
	table.tree.edit(table.tree.get(id('Bo'))).owner = 'bob';
	table.settle();
	table.roller = () => faces.shift()!;
	const send = (as: string, m: object) => {
		const { log } = table.handle(as, { t: 'say', ...m } as ClientMessage);
		const line = (p: string): LogEntry | undefined =>
			log && table.linesFor(p, [{ ...log, at: 1 }])[0];
		return { gina: line('gina'), alice: line('alice'), bob: line('bob'), later: line('later') };
	};
	return { id, send, table };
}

describe('talk', () => {
	it('is said to everyone as it was typed', () => {
		const { send } = game();
		const said = send('alice', { text: '  I open 1 door, "slowly".  ' });
		const line = { who: 'Alice', by: 'alice', kind: 'chat', text: 'I open 1 door, "slowly".' };
		for (const got of Object.values(said)) expect(got).toEqual({ at: 1, ...line });
		expect(send('alice', { text: '  ' }).gina).toBeUndefined();
		expect(() => send('alice', { text: 'x'.repeat(2001) })).toThrow('at most 2000 letters');
	});

	it('whispers to one person, and nobody else is sent a thing, the GM neither', () => {
		const { send } = game();
		const { gina, alice, bob, later } = send('alice', { text: 'I have the ledger', to: 'bob' });
		expect(bob).toMatchObject({ who: 'Alice', to: 'Bob', text: 'I have the ledger' });
		expect(alice).toEqual(bob);
		expect([gina, later]).toEqual([undefined, undefined]);
		for (const to of ['alice', 'nobody', '*', 7])
			expect(() => send('alice', { text: 'hm', to })).toThrow('not here');
	});

	it('speaks as a character of one’s own, whose name only those who see it are told', () => {
		const { send, id } = game();
		const { gina, alice, bob } = send('alice', { text: 'Who is there?', as: id('Mira') });
		expect(gina).toMatchObject({ who: 'Alice', by: 'alice' });
		expect(read(gina!.as!)).toBe('Mira');
		expect(alice).toEqual(gina);
		expect(bob).toEqual({ at: 1, who: { p: 'Someone' }, kind: 'chat', text: 'Who is there?' });
	});

	it('lets a GM speak as whom no player has, and a player as nobody else', () => {
		const { send, id } = game();
		expect(read(send('gina', { text: 'Boo', as: id('Hermit') }).bob!.as!)).toBe('Hermit');
		const boo = send('gina', { text: 'Boo', as: id('Ghost'), to: 'bob' });
		expect(boo.bob).toEqual({
			...{ at: 1, who: { p: 'Someone' }, kind: 'chat', text: 'Boo' },
			to: 'Bob'
		});
		expect(boo.alice).toBeUndefined();
		for (const [who, as] of [
			['gina', 'Bo'],
			['bob', 'Hermit'],
			['gina', 'Rope']
		])
			expect(() => send(who, { text: 'Boo', as: id(as) })).toThrow("isn't yours to speak as");
		// A guessed id of what is hidden is told nothing, not even its name.
		expect(() => send('bob', { text: 'Boo', as: id('Ghost') })).toThrow('That is gone.');
	});
});

describe('dice in the chat', () => {
	it('are rolled, and refused rather than said when they can’t be read', () => {
		const { send } = game([3, 4]);
		expect(send('bob', { text: '2d6 for the door' }).alice).toMatchObject({
			kind: 'dice',
			roll: { out: '7' }
		});
		expect(() => send('bob', { text: 'CC<=50' })).toThrow("isn't dice");
	});

	it('meant for one person are a secret that they and the GM read', () => {
		const { send, id } = game([5]);
		const typed = { text: '1d6+{Luck}', from: id('Mira'), to: 'bob' };
		const { gina, alice, bob, later } = send('alice', typed);
		for (const got of [gina, alice, bob])
			expect(got).toMatchObject({ to: 'Bob', roll: { out: '47', secret: true } });
		const kept = { text: { p: 'rolls in secret' }, roll: { faces: [], hidden: true } };
		expect(later).toEqual({ at: 1, who: 'Alice', by: 'alice', kind: 'dice', ...kept });
	});
});
