import { describe, expect, it } from 'vitest';
import millCreek from '../../../systems/mill-creek.json';
import { hereFor, seatIn, type Seat } from './here';
import { Table } from './table';

/** Mill Creek with Gina as GM, and Alice and Bob; the torn page and the cellar are hidden. */
function room() {
	const table = Table.create(millCreek, { id: 'gina', name: 'Gina' });
	table.join('alice', 'Alice');
	table.join('bob', 'Bob');
	const id = (name: string) => table.tree.all().find((t) => t.name === name)!.id;
	const see = (who: string, seats: Record<string, Seat>) =>
		hereFor(table, table.viewer(who), Object.entries(seats));
	return { table, id, see };
}

describe('who is where', () => {
	it('tells of open windows and fields only to those who may see them', () => {
		const { id, see } = room();
		const page = id('Torn page');
		const mill = id('The old mill');
		const seats = {
			gina: { open: [mill, page, id('The cellar')], field: { id: page, field: 'x' } },
			alice: { open: [] },
			bob: { open: [mill] }
		};
		expect(see('bob', seats).here).toEqual([
			{ person: 'gina', open: [mill] },
			{ person: 'alice', open: [] }
		]);
		expect(see('gina', { ...seats, alice: seats.gina }).here[0].field?.id).toBe(page);
	});

	it('lets a pointer out only where everybody here may look', () => {
		const { table, id, see } = room();
		const mill = id('The old mill');
		const page = id('Torn page');
		const pages = (who: string[]) =>
			Object.fromEntries(who.map((p) => [p, { open: [mill, page] }]));
		expect(see('gina', pages(['gina', 'alice', 'bob'])).point).toEqual([mill]);
		table.handle('gina', { t: 'seen', id: page, who: ['alice'] });
		expect(see('gina', pages(['gina', 'alice', 'bob'])).point).toEqual([mill]);
		// With Bob gone, everybody may look at it.
		expect(see('gina', pages(['gina', 'alice'])).point).toEqual([mill, page]);
		expect(see('gina', pages(['gina'])).point).toEqual([]);
	});

	it("joins a person's tabs", () => {
		const { table, id } = room();
		const [a, b] = [id('Alice'), id('Bob')];
		const tabs: [string, Seat][] = [
			['alice', { open: [a] }],
			['alice', { open: [a, b] }]
		];
		expect(hereFor(table, table.viewer('bob'), tabs).here).toEqual([
			{ person: 'alice', open: [a, b] }
		]);
	});

	it('takes only what a page may say', () => {
		expect(seatIn({ open: ['a', 3, 'a', ''], field: { id: 'a' }, more: 1 })).toEqual({
			open: ['a']
		});
		expect(seatIn({ open: Array.from({ length: 99 }, (_, i) => `w${i}`) })?.open).toHaveLength(40);
		expect(seatIn({ open: 'all' })).toBeUndefined();
		expect(seatIn(null)).toBeUndefined();
	});
});
