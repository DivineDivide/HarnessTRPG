import { afterEach, expect, test } from 'vitest';
import { press, shortcut } from './shortcuts.svelte';

const ends: (() => void)[] = [];
afterEach(() => ends.splice(0).forEach((end) => end()));

/** What each press runs while these are there, or 'free' where it stays the browser's. */
function pressing(...keys: string[]) {
	let ran = '';
	for (const k of keys) ends.push(shortcut({ keys: k, does: k, run: () => (ran = k) }));
	return (key: string, code: string, shiftKey = false) => {
		ran = '';
		let kept = true;
		const target = { closest: () => null };
		const held = { metaKey: true, ctrlKey: true, altKey: false, shiftKey };
		const preventDefault = () => (kept = false);
		press({ key, code, target, ...held, preventDefault } as unknown as KeyboardEvent);
		return kept ? 'free' : ran;
	};
}
const FOUR = ['mod+]', 'mod+[', 'mod+shift+]', 'mod+shift+['];

test('a bracket is the same key with Shift, which types a brace', () => {
	const on = pressing(...FOUR);
	expect(on(']', 'BracketRight')).toBe('mod+]');
	expect(on('[', 'BracketLeft')).toBe('mod+[');
	expect(on('}', 'BracketRight', true)).toBe('mod+shift+]');
	expect(on('{', 'BracketLeft', true)).toBe('mod+shift+[');
});

test('a keyboard with another letter at its place has it there', () => {
	const on = pressing(...FOUR);
	expect(on('ü', 'BracketLeft')).toBe('mod+[');
	expect(on('*', 'BracketRight', true)).toBe('mod+shift+]');
});

test('a bracket that stands elsewhere is still what is written on it', () => {
	const on = pressing(...FOUR);
	expect(on('[', 'BracketRight')).toBe('mod+[');
	expect(on('{', 'BracketRight', true)).toBe('mod+shift+[');
});

test('another shortcut whose letter stands at that place comes first', () => {
	const on = pressing('mod+z', ...FOUR);
	expect(on('z', 'BracketLeft')).toBe('mod+z');
});

test('while nothing means them, the brackets are the browser’s', () => {
	const on = pressing('mod+z');
	expect(on('[', 'BracketLeft')).toBe('free');
	expect(on('{', 'BracketLeft', true)).toBe('free');
});

test('a shortcut that says no leaves its keys to the browser', () => {
	const on = pressing('mod+z');
	let means = false;
	let ran = 0;
	ends.push(shortcut({ keys: 'mod+c', run: () => ran++, when: () => means }));
	expect(on('c', 'KeyC')).toBe('free');
	expect(ran).toBe(0);
	means = true;
	expect(on('c', 'KeyC')).not.toBe('free');
	expect(ran).toBe(1);
});
