import { describe, expect, it } from 'vitest';
import { readSystem } from '../../worker/system';
import { Table } from '../../worker/table';
import type { ViewField, ViewThing } from '../../worker/protocol';
import { copyFields, pasteFields } from './copy';

/** Ash with a block of fields that read each other, and Bea, who has some of the same names. */
function room() {
	const box = (x: number) => ({ tab: 'main', box: { x, y: 200, w: 96, h: 56 } });
	const file = {
		format: 2,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'R',
			fields: [{ id: 'turn', label: 'Turn', kind: 'clock', value: 3 }],
			holds: [
				{
					kind: 'character',
					name: 'Ash',
					tabs: [{ id: 'main', name: 'Main' }],
					fields: [
						{ id: 'dex', label: 'DEX', kind: 'number', value: 3 },
						{ id: 'hp', label: 'HP', kind: 'resource', value: { cur: 4, max: 9 }, ...box(400) },
						{ id: 'arm', label: 'Armor', kind: 'number', value: 2, bind: 'b', ...box(496) },
						{ id: 'left', label: 'Left', kind: 'clock', value: 5, bind: 'b', ...box(592) },
						{
							id: 'def',
							label: 'Defense',
							kind: 'formula',
							formula: '@arm + @dex * 2',
							showIf: '@hp.max > 1',
							hideLabel: true,
							...box(688)
						}
					]
				},
				{ kind: 'character', name: 'Bea', fields: { HP: [1, 2], DEX: 5 } }
			]
		}
	};
	expect(() => readSystem(file)).not.toThrow();
	const table = Table.create(file, { id: 'gina', name: 'Gina' });
	const { things } = table.view('gina');
	const thing = (name: string) => things.find((t) => t.name === name) as ViewThing;
	return { things, ash: thing('Ash'), bea: { ...thing('Bea'), tabs: [{ id: 'one', name: '1' }] } };
}

describe('copying fields', () => {
	const { things, ash, bea } = room();
	const clip = copyFields(ash, ['hp', 'arm', 'left', 'def'], things);
	// As another tab reads it: what is copied goes through the browser's storage.
	const made = pasteFields(JSON.parse(JSON.stringify(clip)), bea, 'one', things);
	const by = (label: string) => made.find((f) => f.label === label)!;

	it('keeps values, kinds and settings, where they stood', () => {
		expect(made.map((f) => [f.label, f.kind, f.value, f.box!.x])).toEqual([
			['HP 2', 'resource', { cur: 4, max: 9 }, 400],
			['Armor', 'number', 2, 496],
			['Left', 'clock', 5, 592],
			['Defense', 'formula', '', 688]
		]);
		expect(made.every((f) => f.tab === 'one')).toBe(true);
		expect(by('Defense').hideLabel).toBe(true);
		expect(by('Armor').bind).toBe(by('Left').bind);
		expect(by('Armor').bind).not.toBe('b');
	});

	it('has formulas read the copies beside them, and else the new sheet’s own field', () => {
		const dex = bea.fields.find((f) => f.label === 'DEX')!.id;
		expect(by('Defense').formula).toBe(`@${by('Armor').id} + @${dex} * 2`);
		expect(by('Defense').showIf).toBe(`@${by('HP 2').id}.max > 1`);
	});

	it('keeps a tree as it is set up, and nothing of the rows it was sent', () => {
		const set = { value: 'a', from: 'gm!list', parents: { a: '' } };
		const nodes = [{ id: 'a', name: 'Secret', parent: null }];
		const f = { id: 'path', label: 'Path', kind: 'tree', ...set, nodes, loose: nodes };
		const sheet = { ...ash, fields: [...ash.fields, f as unknown as ViewField] };
		const copied = copyFields(sheet, ['path'], things);
		expect(JSON.stringify(copied)).not.toMatch(/Secret/);
		expect(pasteFields(copied, bea, 'one', things)).toMatchObject([{ kind: 'tree', ...set }]);
	});

	it('steps aside from what stands there already', () => {
		const twice = pasteFields(clip, ash, 'main', things);
		expect(twice[0].box).toMatchObject({ x: 416, y: 216 });
		expect(twice[0].label).toBe('HP 2');
	});
});

describe('copying a table with what belongs to it', () => {
	/** Ash's acts, each with a button, the HP that a press costs, and the tree drawn of the acts. */
	function room() {
		const at = (y: number) => ({ tab: 'main', box: { x: 0, y, w: 240, h: 96 } });
		const who = (name: string, id: string, fields: object[]) => ({
			...{ kind: 'character', name, id, open: 'all', fields },
			tabs: [{ id: 'main', name: 'Main' }]
		});
		const acts = {
			...{ id: 'acts', label: 'Acts', kind: 'table', ...at(0) },
			columns: [
				{ id: 'nm', name: 'Name', kind: 'text' },
				{ id: 'use', name: 'Use', kind: 'button' }
			],
			value: [{ id: 'r1', cells: { nm: 'Hit' } }]
		};
		const rules = [{ id: 'ru', when: { press: 'use' }, then: ['@hp -= 1'] }];
		const hp = { id: 'hp', label: 'HP', kind: 'number', value: 10, rules, ...at(200) };
		const parents = { r1: '' };
		const tree = { ...{ id: 'tr', label: 'Tree', kind: 'tree', value: 'r1' }, parents, ...at(400) };
		const ash = who('Ash', 'ash', [acts, hp, { ...tree, from: 'ash!acts' }]);
		const holds = [ash, who('Bea', 'bea', [])];
		const file = { format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'R', holds } };
		const table = Table.create(file, { id: 'gina', name: 'Gina' });
		const thing = (name: string) =>
			table.view('gina').things.find((t) => t.name === name) as ViewThing;
		const field = (name: string, label: string) =>
			thing(name).fields.find((f) => f.label === label)!;
		const paste = (labels: string[], to: string) => {
			const { things } = table.view('gina');
			const ids = labels.map((l) => field('Ash', l).id);
			const clip = JSON.parse(JSON.stringify(copyFields(thing('Ash'), ids, things)));
			const fields = pasteFields(clip, thing(to), 'main', things);
			table.handle('gina', { t: 'addFields', id: thing(to).id, fields });
			table.settle();
		};
		return { table, thing, field, paste };
	}

	it('has each button do what stands beside it, and not what the other one does', () => {
		const { table, thing, field, paste } = room();
		paste(['Acts', 'HP'], 'Ash');
		expect(thing('Ash').fields.map((f) => f.label)).toEqual([
			'Acts',
			'HP',
			'Tree',
			'Acts 2',
			'HP 2'
		]);
		const press = (label: string) => {
			const { id, columns, value } = field('Ash', label);
			const at = { row: (value as readonly { id: string }[])[0].id, column: columns![1].id };
			table.handle('gina', { t: 'press', id: thing('Ash').id, field: id, ...at });
			return [field('Ash', 'HP').value, field('Ash', 'HP 2').value];
		};
		expect(press('Acts')).toEqual([9, 10]);
		expect(press('Acts 2')).toEqual([9, 9]);
	});

	it('draws a tree from the table that came with it', () => {
		const { thing, field, paste } = room();
		paste(['Acts', 'Tree'], 'Bea');
		const acts = field('Bea', 'Acts');
		const tree = field('Bea', 'Tree');
		expect(tree.from).toBe(`${thing('Bea').id}!${acts.id}`);
		expect(tree.nodes).toMatchObject([{ id: 'r1', name: 'Hit' }]);
		expect(acts.value).toMatchObject([{ id: 'r1', cells: { [acts.columns![0].id]: 'Hit' } }]);
	});
});
