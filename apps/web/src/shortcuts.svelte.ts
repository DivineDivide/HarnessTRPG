import { SvelteSet } from 'svelte/reactivity';

export interface Shortcut {
	/** As 'mod+shift+z', 'delete' or '?'. `mod` is ⌘ on a Mac and Ctrl elsewhere. */
	keys: string;
	/** What it does, as the list under ? says it. Left out where the list has it by other keys. */
	does?: string;
	run: () => void;
	/** Held down, it still runs once. */
	once?: true;
	/** It also runs while a text box has the cursor. */
	typing?: true;
	/** Where it says no, the keys stay the browser's. */
	when?: () => boolean;
}

/** The shortcuts of whatever is on the screen now. */
export const shortcuts = new SvelteSet<Shortcut>();

/** Adds a shortcut while a component is there: `$effect(() => shortcut({ … }))`. */
export function shortcut(s: Shortcut): () => void {
	shortcuts.add(s);
	return () => shortcuts.delete(s);
}

const mac = /Mac|iPhone|iPad/.test(navigator.platform);

export function written(keys: string): string {
	const parts = keys.split('+');
	const key = parts.pop()!;
	// A Mac writes ⌘ last, and Windows Ctrl first.
	const held = mac
		? parts.map((k) => (k === 'mod' ? '⌘' : '⇧')).reverse()
		: parts.map((k) => (k === 'mod' ? 'Ctrl+' : 'Shift+'));
	return held.join('') + key.charAt(0).toUpperCase() + key.slice(1);
}

/** With Shift most keyboards type } for ], and some have another letter at its place. */
const BRACKETS: Record<string, string> = {
	'{': '[',
	'}': ']',
	BracketLeft: '[',
	BracketRight: ']'
};

/** What closes at Esc by itself. */
const OPEN = '[popover=auto]:popover-open, [aria-modal=true]';
export const nothingOpen = () => !document.querySelector(OPEN);

/** Esc is for whatever takes it. One that nobody took leaves the text box, which keeps its text. */
function leave(e: KeyboardEvent): void {
	const box = e.target as HTMLElement;
	if (!box.matches('input, textarea') || e.isComposing) return;
	if (e.defaultPrevented || !nothingOpen()) return;
	e.preventDefault();
	box.blur();
}

/** Runs the shortcut an event presses. In a text box most presses belong to the text. */
export function press(e: KeyboardEvent): void {
	if (e.key === 'Escape') return leave(e);
	const at = e.target as HTMLElement;
	const typing = !!at.closest('input, textarea, [contenteditable]');
	if (e.altKey || e.isComposing) return;
	// A letter typed in an open list picks from the list.
	if (e.defaultPrevented) return;
	const mod = mac ? e.metaKey : e.ctrlKey;
	// Shift makes a digit another sign, and not the same one everywhere, so it goes by its place.
	// Except for ?, which is one of those signs on some keyboards.
	const digit = e.shiftKey && e.key !== '?' && /^Digit(\d)$/.exec(e.code)?.[1];
	const key = digit || e.key.toLowerCase();
	const find = (key: string) => {
		// ? is typed with Shift on many keyboards, so its own Shift doesn't count.
		const name = [mod && 'mod', e.shiftKey && key !== '?' && 'shift', key]
			.filter(Boolean)
			.join('+');
		return [...shortcuts]
			.filter((s) => s.keys === name && (s.typing || !typing) && (s.when?.() ?? true))
			.at(-1);
	};
	// The place comes second: where Z is typed at the place of [, ⌘Z still takes back.
	const hit = find(BRACKETS[key] ?? key) ?? find(BRACKETS[e.code]);
	if (!hit) return;
	e.preventDefault();
	if (!(hit.once && e.repeat)) hit.run();
}
