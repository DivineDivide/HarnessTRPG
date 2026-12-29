import { expect, test } from 'vitest';
import { gapAt } from './order';

/** Three in a row of 100 px each, and a fourth under the first. */
const boxes = ['a', 'b', 'c', 'd'].map((id, i) => {
	const [left, top] = [(i % 3) * 100, Math.floor(i / 3) * 80];
	return { id, left, right: left + 96, top, bottom: top + 76 };
});
const at = (x: number, y: number) => {
	const gap = gapAt(boxes, x, y)!;
	return `${gap.before} · ${gap.line.side} ${gap.line.id}`;
};

test('a point falls in the gap nearest to it', () => {
	expect(at(10, 40)).toBe('a · before a');
	expect(at(80, 40)).toBe('b · after a');
	expect(at(110, 40)).toBe('b · after a');
	expect(at(290, 40)).toBe('d · after c');
	expect(at(10, 100)).toBe('d · before d');
	expect(at(80, 100)).toBe('null · after d');
	expect(at(250, 300)).toBe('null · after d');
});

test('nothing has no gap', () => expect(gapAt([], 1, 1)).toBeUndefined());
