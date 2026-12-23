import { expect, test } from 'vitest';
import { byLetters } from './pick';

const names = ['Alice', 'Backpack', 'Bob', 'Cultist'];

test('typed letters find the option they start', () => {
	expect(byLetters(names, 'c', 0)).toBe(3);
	expect(byLetters(names, 'bo', 1)).toBe(2);
});

test('the same letter again goes to the next, and round', () => {
	expect(byLetters(names, 'b', 0)).toBe(1);
	expect(byLetters(names, 'bb', 1)).toBe(2);
	expect(byLetters(names, 'b', 2)).toBe(1);
});

test('letters nothing starts with stay put', () => {
	expect(byLetters(names, 'x', 2)).toBe(2);
});
