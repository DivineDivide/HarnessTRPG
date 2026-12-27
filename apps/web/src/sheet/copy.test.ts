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
