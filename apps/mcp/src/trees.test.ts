// An agent and a tree in the real room: what it asks the tools for, and what the people there get.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { fieldOf } from '../../web/worker/fields';
import type { ViewField } from '../../web/worker/protocol';
import { Claude, linkTo, Page, room, start } from '../../web/worker/testing/pages';
import { Bridge } from './bridge';
import { call } from './tools';

declare global {
	/** The Worker's bindings, which only its own types know, and nothing here asks for. */
	interface Env {}
}

start();

/** Lets this page's agent in, and keeps all that it is ever told. */
async function agentOf(page: Page, name: string) {
	const bridge = new Bridge();
	onTestFinished(() => bridge.leave());
	const heard: string[] = [];
	const use = async (tool: string, args: object, fails: boolean) => {
		const { content, isError } = await call(bridge, tool, args as Record<string, unknown>);
		const said = content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
		heard.push(said);
		expect(!!isError, said).toBe(fails);
		return said;
	};
	const does = (tool: string, args: object = {}) => use(tool, args, false);
	const refused = (tool: string, args: object) => use(tool, args, true);
	await does('join', { link: linkTo(name, await Claude.key(page)) });
	return { bridge, heard, does, refused };
}
type Agent = Awaited<ReturnType<typeof agentOf>>;

const NAMES = ['Fireseed', 'Blastwave', 'Icewall', 'Stormcall'];
/** A field of this thing, set as `edit_fields` takes it. */
const set = (thing: string, ...fields: object[]) => ['edit_fields', { thing, fields }] as const;
const path = (more: object) => set('Bob', { field: 'Path', ...more });
const HANG = [
	{ row: 'Icewall', below: 'Blastwave' },
	{ row: '2', below: 'fireseed' },
	{ row: 'Fireseed', below: '' }
];
/** A table on Bob, and a tree of it hung three deep from a list that begins at the leaf. */
async function plant({ does }: Agent) {
	await does(...set('Bob', { field: 'Upgrades', add: 'table' }));
	const rows = NAMES.map((Name) => ({ cells: { Name } }));
	await does('edit_table', { thing: 'Bob', table: 'Upgrades', rows });
	return does(...path({ add: 'tree', from: 'Bob!Upgrades', hang: HANG }));
}
const GROWN = [
	'- Path (tree): none picked; 3 rows; draws the rows of Upgrades',
	'  - Fireseed',
	'    - Blastwave',
	'      - Icewall',
	'  not on the tree: Stormcall'
];
const read = async ({ does }: Agent, thing = 'Bob', field = 'Path') =>
	(await does('read', { thing, field })).split('\n');
/** The agent hears of a change by its own socket, maybe after the page does. */
const soon = (look: () => Promise<void>) => vi.waitFor(look, 5000);

describe('an agent and a tree', () => {
	it('makes a table and a tree of it in one draft, which is one step once it is agreed to', async () => {
		const name = await room();
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.send({ t: 'owner', id: gina.thing('Bob').id, owner: 'bob' });
		const agent = await agentOf(bob, name);
		expect(await plant(agent)).toContain('- Path: Icewall hangs from Blastwave');
		expect(await read(agent)).toEqual(GROWN);
		await agent.does('apply', { asked: 'Grow me a tree' });
		await gina.until(() => gina.view.asks.length === 1);
		expect(fieldOf(gina.thing('Bob'), 'Path')).toBeUndefined();

		await gina.send({ t: 'settle', id: gina.view.asks[0].id, apply: true });
		const field = (label: string) => fieldOf(bob.thing('Bob'), label) as ViewField | undefined;
		await bob.until(() => !!field('Path')?.nodes);
		const ids = new Map(field('Path')!.nodes!.map((n) => [n.id, n.name]));
		expect(field('Path')!.nodes!.map((n) => [n.name, ids.get(n.parent ?? '')])).toEqual([
			['Fireseed', undefined],
			['Blastwave', 'Fireseed'],
			['Icewall', 'Blastwave']
		]);
		await soon(async () => expect((await read(agent)).slice(-GROWN.length)).toEqual(GROWN));
		const [root] = ids.keys();
		await bob.send({ t: 'node', id: bob.thing('Bob').id, field: field('Path')!.id, row: root });
		await soon(async () => expect((await read(agent))[1]).toBe('  - Fireseed (picked)'));
		expect(await agent.does('read', { thing: 'Bob' })).toMatch(
			/^- Path \(tree\): Fireseed; 3 rows$/m
		);
		expect(agent.heard.join('\n')).not.toMatch(new RegExp([...ids.keys()].join('|')));

		await bob.send({ t: 'undo' });
		await gina.send({ t: 'undo' });
		await bob.until(() => !field('Path') && !field('Upgrades'));
	});

	it('hangs it anew as told, also what had come off before', async () => {
		const name = await room();
		const agent = await agentOf(await Page.open(name, 'gina'), name);
		await plant(agent);
		// Turned over in one call, and then by taking the root off first.
		await agent.does(
			...path({
				hang: [
					{ row: 'Fireseed', below: 'Blastwave' },
					{ row: 'Blastwave', below: 'Icewall' },
					{ row: 'Icewall', below: '' }
				]
			})
		);
		const over = ['  - Icewall', '    - Blastwave', '      - Fireseed'];
		expect((await read(agent)).slice(1, 4)).toEqual(over);
		await agent.does(...path({ hang: [{ row: 'Icewall', below: 'off' }] }));
		const off = ['  - Blastwave', '    - Fireseed', '  not on the tree: Icewall, Stormcall'];
		expect((await read(agent)).slice(1)).toEqual(off);
		await agent.does(...path({ hang: [{ row: 'Icewall', below: 'Fireseed' }] }));
		const back = ['  - Blastwave', '    - Fireseed', '      - Icewall'];
		expect((await read(agent)).slice(1, 4)).toEqual(back);
	});

	it('refuses a mistake in words that help, and keeps nothing of the call', async () => {
		const name = await room();
		const agent = await agentOf(await Page.open(name, 'gina'), name);
		await plant(agent);
		const was = await agent.does('review');
		const loop = [
			{ row: 'Stormcall', below: '' },
			{ row: 'Fireseed', below: 'Icewall' }
		];
		const add = { field: 'Second', add: 'tree', from: 'Upgrades' };
		for (const [args, says] of [
			[path({ hang: loop }), /Fireseed below Icewall below Blastwave below Fireseed is a loop/],
			[path({ hang: [{ row: 'Frost', below: '' }] }), /no row Frost. It has 4: 1 Fireseed/],
			[path({ hang: 'Fireseed' }), /hang is a list of objects/],
			[path({ value: 'Icewall' }), /takes no value: .*people pick one/],
			[set('Bob', { ...add, from: 'Upgrade' }), /Bob has no field Upgrade/],
			[set('Bob', { ...add, from: 'HP' }), /HP is no table/],
			[set('Bob', { ...add, from: '', hang: HANG }), /draws no table.*name one with from/],
			[set('Bob', { field: 'HP', hang: HANG }), /hang is for a tree, and HP is .* resource/]
		] as const)
			expect(await agent.refused(...args)).toMatch(says);
		expect(await agent.does('review')).toBe(was);
	});

	it('learns nothing of a table that its person may not read', async () => {
		const upgrades = {
			...{ id: 'upgrades', label: 'Upgrades', kind: 'table' },
			columns: [{ id: 'name', name: 'Name', kind: 'text' }],
			value: NAMES.map((name, i) => ({ id: `row${i}`, cells: { name } }))
		};
		const tree = { id: 'path', label: 'Path', kind: 'tree', value: 'row1' };
		const drawn = { from: '{GM}vault!upgrades', parents: { row0: '', row1: 'row0' } };
		const holds = [
			{ id: 'vault', kind: 'note', name: 'Vault', seen: 'gm', fields: [upgrades] },
			{
				...{ kind: 'character', name: 'Bob', open: 'all' },
				fields: [
					{ ...tree, ...drawn },
					{ id: 'bare', label: 'Bare', kind: 'tree' }
				]
			}
		];
		const name = await room({
			...{ format: 2, dice: 'DiceBot' },
			room: { kind: 'room', name: 'R', holds }
		});
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.send({ t: 'owner', id: gina.thing('Bob').id, owner: 'bob' });
		await bob.until(() => bob.thing('Bob').edit);
		const [gm, agent] = [await agentOf(gina, name), await agentOf(bob, name)];
		expect(await read(gm)).toContain('    - Blastwave (picked)');

		// Whatever it asks of the one, it is told what it is told of a tree that draws nothing.
		const both = async (ask: (field: string) => Promise<unknown>) => {
			const [hidden, bare] = [await ask('Path'), await ask('Bare')];
			expect(JSON.stringify(hidden).replaceAll('Path', 'Bare')).toBe(JSON.stringify(bare));
		};
		await both((field) => read(agent, 'Bob', field));
		expect(await read(agent)).toEqual(['- Path (tree): (empty)']);
		for (const row of ['1', 'Fireseed', 'Nothing'])
			await both((field) => agent.refused(...set('Bob', { field, hang: [{ row, below: '' }] })));
		const from = (of: string) => agent.refused(...path({ from: `${of}!Upgrades`, hang: HANG }));
		expect((await from('Vault')).replaceAll('Vault', 'Nowhere')).toBe(await from('Nowhere'));
		await agent.does('read');
		await agent.does('read', { thing: 'Bob' });
		// The names it said itself come back to it in a refusal, and nothing else of them.
		const told = agent.heard.filter((x) => !/There is nothing called/.test(x)).join('\n');
		expect(told).not.toMatch(/Vault|Upgrades|row\d|Blastwave|Icewall|Stormcall/);
		expect(JSON.stringify(agent.bridge.view)).not.toMatch(/Vault|Upgrades|row\d|Fireseed/);
	});
});
