// An agent brings lists from a campaign folder into the real room, and what others get of it.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fieldOf } from '../../web/worker/fields';
import type { RoomView, ViewField } from '../../web/worker/protocol';
import { Table } from '../../web/worker/table';
import { Page, room, start } from '../../web/worker/testing/pages';
import { agentOf, type Agent } from '../testing/agent';
import { MARK } from './file';
import { columnsOf, rowsOf } from './find';
import { readers } from './load';

start();

let dir = '';
beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), 'campaign-'));
	writeFileSync(join(dir, MARK), '{}');
});
afterAll(() => rmSync(dir, { recursive: true }));

let files = 0;
const file = (text: string | object) => {
	const at = join(dir, `${++files}.${typeof text === 'string' ? 'csv' : 'json'}`);
	writeFileSync(at, typeof text === 'string' ? text : JSON.stringify(text));
	return at;
};

const COLUMNS = [
	{ id: 'name', name: 'Name', kind: 'text' },
	{ id: 'hp', name: 'HP', kind: 'number' },
	{ id: 'wounds', name: 'Wounds', kind: 'resource' },
	{ id: 'luck', name: 'Luck', kind: 'track' },
	{ id: 'tags', name: 'Tags', kind: 'tags' },
	{ id: 'twice', name: 'Twice', kind: 'formula', formula: '@hp*2' }
];
const goblin = {
	id: 'goblin',
	cells: { name: 'Goblin', hp: 7, wounds: { cur: 7, max: 7 }, luck: [true, false], tags: ['small'] }
};
const hag = { id: 'hag', cells: { name: 'Bog Hag', hp: 31 } };

/** Gina's room, where Bob plays and a Bestiary is hers alone; and her agent. */
async function lair(value: object[] = [goblin, hag]) {
	const bestiary = { id: 'beasts', label: 'Bestiary', kind: 'table', columns: COLUMNS, value };
	const holds = [
		{ id: 'secrets', kind: 'note', name: 'Secrets', seen: 'gm', fields: [bestiary] },
		{
			...{ id: 'bob', kind: 'character', name: 'Bob', open: 'all' },
			fields: [{ id: 'kit', label: 'Kit', kind: 'table', columns: [COLUMNS[0]], value: [] }]
		}
	];
	const name = await room({
		...{ format: 2, dice: 'DiceBot' },
		room: { id: 'lair', kind: 'room', name: 'Lair', holds }
	});
	const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
	const agent = await agentOf(gina, name);
	const table = () => fieldOf(gina.thing('Secrets'), 'Bestiary') as unknown as ViewField;
	/** A row of the room as a person reads it, by column. */
	const row = (called: string) => {
		const c = columnsOf(table());
		const r = rowsOf(table()).find((r) => r.cells[c[0].id] === called);
		return r && Object.fromEntries(c.map((c) => [c.name, r.cells[c.id]]));
	};
	return { name, gina, bob, agent, table, row };
}
const into = (at: string, more: object = {}) =>
	['load', { file: at, thing: 'Secrets', table: 'Bestiary', ...more }] as const;
const apply = ({ does }: Agent) => does('apply', { asked: 'Load it' });

describe('an agent that loads a file', () => {
	it('puts 200 rows in as one change, loads them again for none, and tells players nothing', async () => {
		const { gina, bob, agent, table, row } = await lair();
		const beasts = (hp: number) =>
			`Name,HP,AC,Attack\n${Array.from({ length: 200 }, (_, i) => `Beast ${i},${i ? i : hp},12,"Bite, claw"`).join('\n')}`;
		const sent = bob.got.length;
		const said = await agent.does(...into(file(beasts(5))));
		expect(said).toMatch(/200 rows: 200 new, 0 changed, 0 as they were/);
		expect(said).toMatch(/2 other rows of Bestiary are not in the file, and stay/);
		expect(said).toMatch(/Players can't see Bestiary/);
		expect(said).toMatch(/The draft has 3 of at most/);
		await apply(agent);
		await gina.until(() => rowsOf(table()).length === 202);
		expect(row('Beast 9')).toMatchObject({ HP: 9, AC: 12, Attack: 'Bite, claw', Twice: '18' });
		expect(columnsOf(table()).map((c) => c.kind)).toEqual([
			...COLUMNS.map((c) => c.kind),
			...['number', 'text']
		]);

		expect(await agent.does(...into(file(beasts(5))))).toMatch(/^Nothing changes: it was so/);
		expect(await agent.does('review')).toBe('The draft is empty.');
		const again = await agent.does(...into(file(beasts(6))));
		expect(again).toMatch(/0 new, 1 changed, 199 as they were/);
		expect(again).toMatch(/Beast 0: HP 5 → 6\n/);
		expect(again).toMatch(/The draft has 1 of at most/);
		await apply(agent);
		await gina.until(() => row('Beast 0')?.HP === 6);

		await agent.does('undo');
		await gina.until(() => row('Beast 0')?.HP === 5);
		await gina.send({ t: 'rename', id: gina.thing('Bob').id, name: 'Rob' });
		await bob.until(() => bob.got.length > sent);
		expect(bob.got.slice(sent), 'only the new name').toHaveLength(1);
		expect(JSON.stringify(bob.got)).not.toMatch(/Beast|Bestiary|Secrets|rows/);
	});

	it('leaves each kind of cell as the file has it, whatever was there', async () => {
		const { gina, agent, row } = await lair();
		const list = file([
			{ Name: 'goblin ', HP: -0.3, Wounds: { cur: 3, max: 9 }, Luck: '3/4', Tags: ['old', 'wet'] },
			{ Name: 'Bog Hag', HP: null, Wounds: 12, Tags: [] },
			{ Name: 'Imp', HP: -7, Wounds: '-2/5', Luck: 1 }
		]);
		await agent.does(...into(list));
		await apply(agent);
		await gina.until(() => !!row('Imp'));
		expect(row('goblin ')).toMatchObject({
			...{ HP: -0.3, Wounds: { cur: 3, max: 9 }, Tags: ['old', 'wet'] },
			Luck: [true, true, true, false]
		});
		expect(row('Bog Hag')).toMatchObject({ Wounds: { cur: 12, max: 12 } });
		expect(row('Bog Hag')!.HP).toBeUndefined();
		expect(row('Imp')).toMatchObject({ HP: -7, Wounds: { cur: -2, max: 5 } });
		expect((row('Imp')!.Luck as boolean[])[0]).toBe(true);
		expect(await agent.does(...into(list))).toMatch(/^Nothing changes/);
	});

	it('has the file win over the room, but only in the columns it has', async () => {
		const { gina, agent, table, row } = await lair();
		const at = { id: gina.thing('Secrets').id, field: 'beasts', row: 'goblin' };
		await gina.send({ t: 'cell', ...at, column: 'hp', text: '2' });
		await gina.send({ t: 'cell', ...at, column: 'tags', text: 'mean' });
		const said = await agent.does(...into(file('Name,HP,Wounds\nGoblin,7,\n')));
		expect(said).toMatch(/Goblin: HP 2 → 7\n/);
		expect(said).toMatch(/Blank in the file and left as in the room.*: Wounds/);
		await apply(agent);
		await gina.until(() => row('Goblin')?.HP === 7);
		expect(row('Goblin')).toMatchObject({ Tags: ['mean'], Wounds: { cur: 7, max: 7 } });
		expect(rowsOf(table())).toHaveLength(2);
	});

	it('refuses a file with a mistake, says where it is, and keeps nothing of it', async () => {
		const { agent } = await lair([goblin, hag, { id: 'hag2', cells: { name: 'bog hag' } }]);
		const many = `Name\n${Array.from({ length: 1001 }, (_, i) => `B${i}`).join('\n')}`;
		for (const [text, why] of [
			['Name,HP\nImp,3\nGoblin,ten', /line 3, Goblin: HP takes a number, not “ten”/],
			['Name,Wounds\nImp,3 of 9', /line 2, Imp: Wounds takes a number, or two such as 7\/10/],
			['Name,Luck\nImp,-1', /Luck takes how many boxes/],
			['Name,HP\nImp,3\nOrc,4\nimp,5', /imp is in the file twice: line 2 and line 4/],
			['Name,HP\n,3', /line 2 has nothing under Name/],
			['Name,Twice\nImp,6', /Twice is worked out by the room/],
			['Name,HP\nBog Hag,3', /2 rows called Bog Hag/],
			[`Name,${'x'.repeat(41)}\nImp,3`, /at most 40 letters/],
			[many, /1001 rows, and a table holds at most 1000/],
			[many.replace('\nB0', ''), /at most 1000 rows/]
		] as const)
			expect(await agent.refused(...into(file(text)))).toMatch(why);
		expect(await agent.refused('load', { file: 'x', thing: 'Secrets', table: 'Beast' })).toMatch(
			/has no field Beast/
		);
		expect(await agent.does('review')).toBe('The draft is empty.');
	});

	it('says so when the draft would be more than the room takes at once', async () => {
		const { agent } = await lair();
		const long = (n: number) =>
			file(Array.from({ length: 60 }, (_, i) => ({ Name: `${n} ${i}`, Tale: 'x'.repeat(9_000) })));
		await agent.does(...into(long(1)));
		expect(await agent.refused(...into(long(2)))).toMatch(/more than the room takes at once/);
		await apply(agent);
		await agent.does(...into(long(2)));
	});

	it('stops at a table that players can read, unless the person says they may', async () => {
		const { gina, bob, agent } = await lair();
		const list = file('Name,HP\nImp,3');
		const { id } = gina.thing('Secrets');
		await gina.send({ t: 'seen', id, who: ['bob'] });
		await agent.does('read');
		expect(await agent.refused(...into(list))).toMatch(/^bob can see what is on Secrets/i);
		await gina.send({ t: 'seen', id, who: 'all' });
		await agent.does('read');
		expect(await agent.refused(...into(list))).toMatch(/^Players can see.*under "Seen by"/);
		await agent.does(...into(list, { players_may_see: true }));
		await apply(agent);
		await bob.until(() => JSON.stringify(bob.view).includes('Imp'));
	});

	it('loads a player’s own list, which waits for the GM', async () => {
		const { name, gina, bob } = await lair();
		await gina.send({ t: 'owner', id: gina.thing('Bob').id, owner: 'bob' });
		await bob.until(() => bob.thing('Bob').edit);
		const agent = await agentOf(bob, name);
		const list = file('Name,Qty\nRope,1\nTorch,5');
		expect(await agent.refused('load', { file: list, thing: 'Secrets', table: 'x' })).toMatch(
			/nothing called Secrets/
		);
		await agent.does('load', { file: list, thing: 'Bob', table: 'Kit' });
		await apply(agent);
		await gina.until(() => gina.view.asks.length === 1);
		await gina.send({ t: 'settle', id: gina.view.asks[0].id, apply: true });
		await bob.until(() => JSON.stringify(bob.thing('Bob')).includes('Torch'));
	});
});

describe('who may read a thing', () => {
	it('is told from what a GM is sent just as the room tells it', () => {
		// A backpack in a character in a scene, with every way to set each of them.
		const kinds = ['scene', 'character', 'backpack'];
		const who = [undefined, 'all', [], ['bob']];
		const owners = [undefined, 'bob', 'GM'];
		const chain = (i: number): object[] =>
			kinds[i] ? [{ id: kinds[i], kind: kinds[i], name: kinds[i], holds: chain(i + 1) }] : [];
		const table = Table.create(
			{ format: 2, dice: 'DiceBot', room: { id: 'r', kind: 'room', name: 'R', holds: chain(0) } },
			{ id: 'gina', name: 'Gina' }
		);
		for (const p of ['bob', 'newcomer']) table.join(p, p);
		let n = 1;
		const idOf = (name: string) => table.tree.all().find((t) => t.name === name)!.id;
		const ids = kinds.map(idOf);
		const pick = <T>(all: T[]) =>
			all[((n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff) >> 8) % all.length];
		let open = 0;
		for (let i = 0; i < 600; i++) {
			for (const id of ids) {
				const t = table.tree.edit(table.tree.get(id));
				Object.assign(t, {
					seen: pick([undefined, [], ['bob']]),
					open: pick(who),
					owner: pick(owners)
				});
			}
			table.settle();
			const v = table.view('gina') as RoomView;
			for (const id of ids) {
				const said = readers(
					v,
					v.things.find((t) => t.id === id)!
				);
				const may = (p: string) => !!table.view(p).things.find((t) => t.id === id)?.inside;
				const set = JSON.stringify(ids.map((id) => table.tree.get(id)));
				expect([said.includes('bob'), said.includes('')], `${id} of ${set}`).toEqual([
					may('bob'),
					may('newcomer')
				]);
				open += +said.includes('bob');
			}
		}
		expect(open).toBeGreaterThan(200);
		expect(open).toBeLessThan(1600);
	});
});
