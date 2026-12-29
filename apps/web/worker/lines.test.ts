import { describe, expect, it } from 'vitest';
import type { ClientMessage, LogEntry, ViewThing } from './protocol';
import { read, type Said, type Words } from './say';
import { Table } from './table';

/** Gina's room: Bo is Bob's, and the Cellar, with a Ghost in it, is hidden from the players. */
function game() {
	const at = { Columns: 4, Rows: 4 };
	const room = {
		kind: 'room',
		name: 'R',
		holds: [
			{
				id: 'mill',
				kind: 'scene',
				name: 'Mill',
				fields: at,
				holds: [{ kind: 'item', name: 'Rope' }]
			},
			{ kind: 'scene', name: 'Cellar', seen: 'gm', fields: at },
			{ kind: 'character', name: 'Bo', open: 'all', fields: { HP: [9, 9] } },
			{ kind: 'character', name: 'Ghost', seen: 'gm', fields: { HP: [5, 5] } }
		]
	};
	const table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	for (const p of ['Alice', 'Bob']) table.join(p.toLowerCase(), p);
	const thing = (name: string, as = 'gina') =>
		table.view(as).things.find((t) => t.name === name) as ViewThing;
	table.tree.edit(table.tree.get(thing('Bo').id)).owner = 'bob';
	table.settle();
	/** What each person is sent of a message, and `new` whoever joins later. */
	const send = (as: string, m: object) => {
		const { log } = table.handle(as, m as ClientMessage);
		table.settle();
		const lines = (p: string): LogEntry | undefined =>
			log && table.linesFor(p, [{ ...log, at: 1 }])[0];
		return {
			gina: lines('gina'),
			alice: lines('alice'),
			bob: lines('bob'),
			new: lines('new'),
			log
		};
	};
	return { table, thing, send };
}

/** The things a line links, by the name it shows. */
const links = (w: Words | undefined): Record<string, string> => {
	if (typeof w !== 'object') return {};
	const { id, v = {} } = w as Said;
	const within = Object.values(v).map((x) => (typeof x === 'object' ? links(x) : {}));
	return Object.assign({}, ...within, id ? { [read(w)]: id } : {});
};

describe('a line of the log', () => {
	it('says who did it, and links each thing for those who see it', () => {
		const { send, thing } = game();
		const [rope, mill, bo] = [thing('Rope').id, thing('Mill').id, thing('Bo').id];
		const { bob, new: later } = send('gina', { t: 'move', id: rope, to: bo });
		expect(bob).toMatchObject({ who: 'Gina (GM)', by: 'gina' });
		expect(read(bob!.text)).toBe('moves Rope from Mill to Bo');
		expect(links(bob!.text)).toEqual({ Rope: rope, Mill: mill, Bo: bo });
		expect(later).toEqual(bob);
	});

	it('gives a name with no link to whoever no longer sees it', () => {
		const { send, thing } = game();
		const rope = thing('Rope').id;
		const { gina, bob } = send('gina', { t: 'move', id: rope, to: thing('Cellar').id });
		expect(links(gina!.text)).toHaveProperty('Cellar');
		expect(read(bob!.text)).toBe('takes Rope');
		expect(JSON.stringify(bob)).not.toMatch(new RegExp(`${rope}|Cellar`));
	});

	it('keeps what changed apart: the thing, the field, what it was and is', () => {
		const { send, thing } = game();
		const bo = thing('Bo');
		const { alice } = send('gina', { t: 'field', id: bo.id, field: bo.fields[0].id, text: '-4' });
		expect(alice!.text).toMatchObject({
			v: { thing: { id: bo.id }, text: { v: { field: 'HP', was: 9, now: 5 } } }
		});
	});

	it('still shows a line from before it had parts', () => {
		const old = { who: 'Gina (GM)', at: 1 };
		expect(
			game().table.linesFor('bob', [
				{ ...old, text: { '*': 'Bo: HP 9 → 5', alice: '' } },
				{ ...old, text: { '*': 'Shoot: (1D6) → 4' }, roll: true }
			])
		).toEqual([
			{ ...old, text: 'Bo: HP 9 → 5' },
			{ ...old, text: 'Shoot: (1D6) → 4', kind: 'dice' }
		]);
	});

	it('names what someone may no longer see, but no longer links it', () => {
		const { table, send, thing } = game();
		const rope = thing('Rope').id;
		const { log } = send('gina', { t: 'copy', id: rope });
		const shown = () => table.linesFor('bob', [{ ...log!, at: 1 }]);
		expect(Object.keys(links(shown()[0].text))).toEqual(['Rope']);
		for (const t of table.tree.all().filter((t) => t.name === 'Rope'))
			send('gina', { t: 'seen', id: t.id, who: [] });
		expect(shown().map((l) => read(l.text))).toEqual(['copies Rope']);
		expect(links(shown()[0].text)).toEqual({});
	});
});
