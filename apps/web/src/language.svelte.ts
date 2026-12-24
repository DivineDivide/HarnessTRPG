// Which language this browser shows the site in. Until someone picks one, it is the browser's own.
export const LANGUAGES = [
	{ id: 'en', name: 'English', tag: 'en', dates: 'en-GB' },
	{ id: 'zh', name: '繁體中文', tag: 'zh-Hant-TW', dates: 'zh-Hant-TW' }
] as const;
type LanguageId = (typeof LANGUAGES)[number]['id'];

const KEY = 'harness-language';

let now = $state.raw<(typeof LANGUAGES)[number]>(LANGUAGES[0]);
/** By their English. Loaded only for whoever reads them. */
let translations = $state.raw<Record<string, string>>({});

export const language = {
	get id() {
		return now.id;
	},
	/** How it writes a date. */
	get dates() {
		return now.dates;
	}
};

/** A phrase in the language that is on; one without a translation stays English. */
export const translated = (phrase: string): string => translations[phrase] ?? phrase;

async function turnTo(id: LanguageId): Promise<void> {
	const words = id === 'zh' ? (await import('./zh')).default : {};
	translations = words;
	now = LANGUAGES.find((x) => x.id === id)!;
	// Chinese letters are drawn differently by region, so the page says which it is.
	document.documentElement.lang = now.tag;
}

/** Turns the page to it at once, and keeps it in this browser when the browser lets us. */
export async function speak(id: LanguageId): Promise<void> {
	await turnTo(id);
	try {
		localStorage.setItem(KEY, id);
	} catch {}
}

function first(): LanguageId {
	try {
		const saved = localStorage.getItem(KEY);
		const known = LANGUAGES.find((x) => x.id === saved);
		if (known) return known.id;
	} catch {}
	return /^zh\b/i.test(navigator.language) ? 'zh' : 'en';
}

/** Before anything is drawn, so that nobody sees the page in another language first. */
export const ready = (): Promise<void> => turnTo(first()).catch(() => {});
