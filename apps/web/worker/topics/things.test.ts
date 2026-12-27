import { describe, expect, it } from 'vitest';
import { run } from '../claude';
import { fieldOf } from '../fields';
import type { ClientMessage, ViewColumn, ViewRow } from '../protocol';
import { Table } from '../table';

/** Gina's room, with Bob, who plays Bo. */
function game() {
	const holds = [{ kind: 'character', name: 'Bo', open: 'all', fields: { HP: [9, 9] } }];
	const file = { format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'R', holds } };
	const table = Table.create(file, { id: 'gina', name: 'Gina' });
	table.join('bob', 'Bob');
	const send = (as: string, m: object) => {
		const { reply } = table.handle(as, m as ClientMessage);
		table.settle();
		return reply as { id: string };
	};
	const thing = (name: string, as = 'gina') => table.view(as).things.find((t) => t.name === name)!;
	const at = (name: string, label: string) => ({
		id: thing(name).id,
		field: fieldOf(thing(name), label)!.id
	});
	const columns = (name: string, as?: string) =>
		fieldOf(thing(name, as), 'Statuses')!.columns as ViewColumn[];
	const rows = (name: string) => fieldOf(thing(name), 'Statuses')!.value as unknown as ViewRow[];
	const left = (name: string) => columns(name).find((c) => c.name === 'Left')!;
	send('gina', { t: 'owner', id: thing('Bo').id, owner: 'bob' });
	return {
		...{ table, send, thing, at, columns, left },
		/** A clock on the room, which only the GM is shown when it is `hidden`. */
		clock(label: string, hidden = false) {
			send('gina', { t: 'addField', id: table.view('gina').room, label, text: '', kind: 'clock' });
			if (hidden) send('gina', { t: 'formula', ...at('R', label), part: 'showIf', text: '1 = 2' });
			const { id, field } = at('R', label);
			return `${id}!${field}`;
		},
		next: (label: string) =>
			send('gina', { t: 'next', ...at('R', label), at: fieldOf(thing('R'), label)!.value }),
		/** Someone's new character, in what is theirs. */
		add: (as: string, name: string) =>
			send(as, { t: 'add', parent: thing(as === 'bob' ? 'Bo' : 'R').id, kind: 'character', name }),
		status(as: string, name: string, turns: number) {
			send(as, { t: 'addRow', ...at(name, 'Statuses'), text: 'Stun' });
			const cell = { ...at(name, 'Statuses'), column: left(name).id, row: rows(name)[0].id };
			send(as, { t: 'cell', ...cell, text: `${turns}` });
		},
		turns: (name: string) => rows(name)[0].cells[left(name).id]
	};
}

describe('a new character', () => {
	it('has statuses that count down with the room’s clock, and stop at 0', () => {
		const g = game();
		g.clock('Turn');
		for (const [who, name] of [
			['bob', 'Wolf'],
			['gina', 'Guard']
		]) {
			g.add(who, name);
			expect(g.thing(name).fields.map((f) => f.label)).toEqual([
				'HP',
				'Notes',
				'Picture',
				'Statuses'
			]);
			g.status(who, name, 2);
		}
		const counted = [1, 2, 3].map(() => {
			g.next('Turn');
			return [g.turns('Wolf'), g.turns('Guard')];
		});
		expect(counted).toEqual([
			[1, 1],
			[0, 0],
			[0, 0]
		]);
	});

	it('counts a player’s by the first clock they see, and tells them of no other', () => {
		const g = game();
		const doom = g.clock('Doom', true);
		g.add('bob', 'Wolf');
		expect(g.left('Wolf')).not.toHaveProperty('rules');
		const turn = g.clock('Turn');
		g.add('bob', 'Raven');
		g.status('bob', 'Raven', 2);
		g.next('Doom');
		expect(g.turns('Raven')).toBe(2);
		g.next('Turn');
		expect(g.turns('Raven')).toBe(1);
		const [rule] = g.columns('Raven', 'bob').find((c) => c.name === 'Left')!.rules!;
		expect(rule.when).toEqual({ tick: turn });
		const sent = JSON.stringify(g.table.view('bob'));
		expect(sent).not.toContain('Doom');
		expect(sent).not.toContain(doom.split('!')[1]);
		// Both its parts are signed by Bob, so they read by his rights and not by the GM's.
		const kept = JSON.stringify(g.table.tree.get(g.thing('Raven').id));
		expect(kept.match(/\{\w+\}/g)).toEqual(['{bob}', '{bob}']);
	});

	it('has no rule where the room has no clock, nor from one added later', () => {
		const g = game();
		g.add('bob', 'Wolf');
		const columns = g.columns('Wolf');
		expect(columns.map((c) => [c.name, c.kind])).toEqual([
			['Name', 'text'],
			['Stacks', 'number'],
			['Left', 'number']
		]);
		g.clock('Turn');
		expect(g.columns('Wolf')).toEqual(columns);
		expect(JSON.stringify(columns)).not.toContain('rules');
	});

	it('is the same from an agent’s draft, each time it is tried', () => {
		const g = game();
		const turn = g.clock('Turn');
		const add = { t: 'add', parent: g.thing('Bo').id, kind: 'character', name: 'Wolf' };
		const list = [{ ...add, mid: 'm' }];
		const [once, again] = [1, 2].map(() => {
			const twin = g.table.twin();
			run(twin, 'bob', 's', list);
			return twin.view('bob').things.find((t) => t.name === 'Wolf')!;
		});
		expect(again).toEqual(once);
		const left = fieldOf(once, 'Statuses')!.columns!.at(-1)!;
		expect(left.rules).toMatchObject([{ when: { tick: turn } }]);
	});

	it('is as it was when it is a copy', () => {
		const g = game();
		g.clock('Turn');
		g.send('gina', { t: 'copy', id: g.thing('Bo').id });
		const all = g.table.view('gina').things.filter((t) => t.kind === 'character');
		expect(all.map((t) => t.fields.map((f) => f.label))).toEqual([['HP'], ['HP']]);
	});
});
