/** Every look a visitor can pick. What each is made of stands in app.css, under its id. */
export const LOOKS = [
	{ id: 'system', name: 'System' },
	{ id: 'light', name: 'Light' },
	{ id: 'dark', name: 'Dark' },
	{ id: 'grimoire', name: 'Grimoire' },
	{ id: 'parchment', name: 'Parchment' },
	{ id: 'neon', name: 'Neon' },
	{ id: 'case', name: 'Case file' }
] as const;
export type LookId = (typeof LOOKS)[number]['id'];

/** index.html reads the same key, before any of this has loaded. */
const KEY = 'harness-look';

export function savedLook(): LookId {
	try {
		const id = localStorage.getItem(KEY);
		return LOOKS.find((l) => l.id === id)?.id ?? 'system';
	} catch {
		return 'system';
	}
}

/** Puts a look on the page, and keeps it in this browser when the browser lets us. */
export function wear(id: LookId): void {
	document.documentElement.dataset.look = id;
	try {
		localStorage.setItem(KEY, id);
	} catch {}
}
