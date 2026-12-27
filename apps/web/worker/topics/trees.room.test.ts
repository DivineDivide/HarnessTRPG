import { describe, expect, it } from 'vitest';
import { fieldOf } from '../fields';
import type { ViewField } from '../protocol';
import { Page, room, start } from '../testing/pages';

start();

const NAMES = ['Fireseed', 'Blastwave', 'Icewall'];
/** Alice's Ada has a tree of the GM's hidden upgrades, and a rule that hears it. */
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		kind: 'room',
		name: 'R',
		holds: [
			{
				id: 'vault',
				kind: 'note',
				name: 'Vault',
				seen: 'gm',
				fields: [
					{
						id: 'upgrades',
						label: 'Upgrades',
						kind: 'table',
						columns: [{ id: 'name', name: 'Name', kind: 'text' }],
						value: NAMES.map((name, i) => ({ id: `row${i}`, cells: { name } }))
					}
				]
			},
			{
				kind: 'character',
				name: 'Ada',
				open: 'all',
				fields: [
					{ id: 'path', label: 'Path', kind: 'tree', from: '{GM}vault!upgrades' },
					{ id: 'says', label: 'Says', kind: 'formula', formula: '{GM}@path' },
					{
						id: 'hp',
						label: 'HP',
						kind: 'number',
						value: 5,
						rules: [{ id: 'a', when: { press: 'path' }, then: ['{GM}HP += 1'] }]
					}
				]
			}
		]
	}
};

const values = (page: Page) =>
	['Path', 'Says', 'HP'].map((label) => fieldOf(page.thing('Ada'), label)!.value);

describe('a tree in the real room', () => {
	it('sends nothing of a hidden table, and once it is open three rows to pick from', async () => {
		const name = await room(file);
		const [gina, alice] = [await Page.open(name, 'gina'), await Page.open(name, 'alice')];
		const ada = gina.thing('Ada').id;
		const on = { id: ada, field: 'path' };
		await gina.send({ t: 'owner', id: ada, owner: 'alice' });
		await alice.until(() => alice.thing('Ada').edit);
		const quiet = alice.got.length;
		await gina.send({ t: 'hang', ...on, row: 'row0', parent: '' });
		await gina.send({ t: 'hang', ...on, row: 'row1', parent: 'row0' });
		await gina.send({ t: 'hang', ...on, row: 'row2', parent: 'row0' });
		await gina.send({ t: 'node', ...on, row: 'row1' });
		await alice.until(() => values(alice)[2] === 6);
		// The one message is of the point that the GM's rule gave her.
		expect(alice.got.slice(quiet).map((m) => m.t)).toEqual(['change']);
		expect(alice.lines().at(-1)).toBe('Gina (GM): Ada: HP 5 → 6');
		expect(values(alice)).toEqual(['', '#REF!', 6]);
		expect(JSON.stringify(alice.got)).not.toMatch(/row\d|Fireseed|Blastwave|Icewall|Vault/);

		for (const t of ['seen', 'open'] as const)
			await gina.send({ t, id: gina.thing('Vault').id, who: 'all' });
		await alice.until(() => !!alice.thing('Vault')?.inside);
		const path = fieldOf(alice.thing('Ada'), 'Path') as ViewField;
		expect(path.nodes?.map((n) => n.name)).toEqual(NAMES);
		expect(await alice.send({ t: 'node', ...on, row: 'row2' })).toBeUndefined();
		expect(alice.lines().at(-1)).toBe('Alice: Ada: Path Blastwave → Icewall · Ada: HP 6 → 7');
		expect(values(alice)).toEqual(['row2', 'Icewall', 7]);
		await alice.send({ t: 'undo' });
		expect(values(alice)).toEqual(['row1', 'Blastwave', 6]);
	});
});
