import { expect, it } from 'vitest';
import { branch, drawingOf } from './tree';

const node = (id: string, parent: string | null = null) => ({ id, name: id.toUpperCase(), parent });
const tree = drawingOf([node('a'), node('b', 'a'), node('d', 'b'), node('c', 'a'), node('z')]);

it('stands each in a column by how deep it hangs', () => {
	expect(tree.spots.map((s) => [s.id, s.depth, s.up?.id])).toEqual([
		['a', 0, undefined],
		['b', 1, 'a'],
		['d', 2, 'b'],
		['c', 1, 'a'],
		['z', 0, undefined]
	]);
	expect([tree.deep, tree.lines]).toEqual([2, 3]);
});

it('goes by the arrows to what is beside it, and nowhere past the edge', () => {
	const from = (id: string) =>
		['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((k) => tree.beside(id, k));
	expect(from('b')).toEqual(['a', 'd', undefined, 'c']);
	expect(from('a')).toEqual([undefined, 'b', undefined, 'z']);
	expect(tree.beside('a', 'Enter')).toBeUndefined();
});

it('lights the way from the root to one', () => {
	expect([...branch(tree.spots, 'd')]).toEqual(['d', 'b', 'a']);
	expect(branch(tree.spots, '').size).toBe(0);
});

it('draws nothing of nothing', () => {
	expect(drawingOf([])).toMatchObject({ spots: [], deep: 0 });
});
