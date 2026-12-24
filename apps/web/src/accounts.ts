// Who this page is, and how it asks the Worker for something.
import { Told } from 'engine/said';
import { say, type Words } from '../worker/say';

/** Test accounts, which only the dev server believes. A built page has none and goes by its cookie. */
export const ACCOUNTS = import.meta.hot ? ['alice', 'bob', 'carol', 'dave', 'erin'] : [];

export const label = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

const KEY = 'harness-account';
let kept: string | null = null;

/** This tab's test account, so two tabs of one browser can be two people. Empty is signed out. */
export const account = {
	get(): string | null {
		if (!ACCOUNTS.length) return null;
		try {
			return sessionStorage.getItem(KEY);
		} catch {
			return kept;
		}
	},
	set(id: string): void {
		kept = id;
		try {
			sessionStorage.setItem(KEY, id);
		} catch {
			// The browser keeps nothing for us: this page still knows.
		}
	}
};

/** An address under /api/, asked as this tab's test account if it has one. */
export function asked(path: string): string {
	const as = account.get();
	return as ? `${path}${path.includes('?') ? '&' : '?'}as=${as}` : path;
}

/** Asks the Worker. A refusal is thrown with the words to show. */
export async function api<T>(path: string, method = 'GET', body?: object): Promise<T> {
	const r = await fetch(asked(path), {
		method,
		...(body && {
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		})
	}).catch(() => null);
	const answer = await r?.json().catch(() => null);
	if (!r || !answer) throw new Told(say('The server is not answering.'));
	if (!r.ok) throw new Told(answer.said);
	return answer;
}

/** What to show of a refusal. */
export const why = (e: unknown): Words => (e instanceof Told ? e.said : String(e));

/** Runs another site's script, only once somebody needs it. */
export const script = (src: string) =>
	new Promise<void>((ok, no) => {
		const el = document.createElement('script');
		el.src = src;
		el.onload = () => ok();
		el.onerror = () => no(new Told(say('{site} is not answering.', { site: new URL(src).host })));
		document.head.append(el);
	});
