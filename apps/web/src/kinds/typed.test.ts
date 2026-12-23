import { describe, expect, it } from 'vitest';
import { willBe } from './typed.svelte';

describe('a number just typed', () => {
	it('shows what it will be before the room answers', () => {
		expect(willBe('-2', '7')).toBe('5');
		expect(willBe('+3', '5')).toBe('8');
		expect(willBe('9/12', '5')).toBe('9');
		expect(willBe('4', '5')).toBe('4');
	});

	it('leaves what is no number, for the room to refuse', () => {
		expect(willBe('lots', '7')).toBe('lots');
		expect(willBe('9'.repeat(400), '7')).toBe('9'.repeat(400));
	});
});
