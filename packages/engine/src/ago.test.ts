import { describe, expect, it } from 'vitest';
import { ago } from './ago';

const now = Date.UTC(2026, 9, 30, 12);
const before = (minutes: number) => now - minutes * 60_000;

describe('ago', () => {
	it('says now under a minute', () => {
		expect(ago(now - 20_000, now, 'en')).toBe('now');
	});

	it('counts in the largest whole unit', () => {
		expect(ago(before(5), now, 'en')).toBe('5 minutes ago');
		expect(ago(before(90), now, 'en')).toBe('1 hour ago');
		expect(ago(before(3 * 24 * 60), now, 'en')).toBe('3 days ago');
		expect(ago(before(16 * 24 * 60), now, 'en')).toBe('2 weeks ago');
		expect(ago(before(100 * 24 * 60), now, 'en')).toBe('3 months ago');
		expect(ago(before(800 * 24 * 60), now, 'en')).toBe('2 years ago');
	});

	it('says yesterday and last month as words', () => {
		expect(ago(before(30 * 60), now, 'en')).toBe('yesterday');
		expect(ago(before(35 * 24 * 60), now, 'en')).toBe('last month');
	});

	it('speaks Traditional Chinese', () => {
		expect(ago(before(3 * 24 * 60), now, 'zh-Hant-TW')).toBe('3 天前');
	});
});
