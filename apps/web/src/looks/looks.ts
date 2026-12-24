import { phrases } from '../../worker/say';

/** Every look a visitor can pick. What each is made of stands in app.css, under its id. */
export const LOOKS = [
	{ id: 'system', name: phrases('System') },
	{ id: 'light', name: phrases('Light') },
	{ id: 'dark', name: phrases('Dark') },
	{ id: 'grimoire', name: phrases('Grimoire') },
	{ id: 'parchment', name: phrases('Parchment') },
	{ id: 'neon', name: phrases('Neon') },
	{ id: 'case', name: phrases('Case file') }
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
