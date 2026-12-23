// Rooms made without signing in. Turnstile keeps programs out, and a day's count keeps the rest few.
import { CAPS } from './caps';
import { say, type Words } from './say';

const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Whether Turnstile vouches for a token, which it does once. */
export async function vouched(token: unknown, secret: string): Promise<boolean> {
	if (typeof token !== 'string' || !token) return false;
	const body = new URLSearchParams({ secret, response: token });
	const answer = await fetch(VERIFY, { method: 'POST', body });
	const out = await answer.json<{ success?: unknown }>().catch(() => null);
	return out?.success === true;
}

/** One home's part of an address: IPv6 gives each home 2^64 of them to pick from. */
export function home(address: string): string {
	if (!address.includes(':')) return address;
	const [before, after = ''] = address.toLowerCase().split('::');
	const parts = (s: string) => (s ? s.split(':') : []);
	const [head, tail] = [parts(before), parts(after)];
	const zeros = Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0');
	const all = address.includes('::') ? [...head, ...zeros, ...tail] : head;
	return all
		.slice(0, 4)
		.map((p) => p.replace(/^0+(?=.)/, ''))
		.join(':');
}

/** The address under a key only the site has, and another name for it every day. */
async function nameless(address: string, day: string, secret: string): Promise<string> {
	const bytes = (s: string) => new TextEncoder().encode(s);
	const how = { name: 'HMAC', hash: 'SHA-256' };
	const key = await crypto.subtle.importKey('raw', bytes(secret), how, false, ['sign']);
	const mark = await crypto.subtle.sign('HMAC', key, bytes(`${day} ${home(address)}`));
	return btoa(String.fromCharCode(...new Uint8Array(mark)));
}

/** Counts one more room for today, or says why there is none. */
export async function book(
	db: D1Database,
	address: string,
	secret: string,
	now = Date.now()
): Promise<Words | undefined> {
	const day = new Date(now).toISOString().slice(0, 10);
	const who = await nameless(address, day, secret);
	const [, { meta }] = await db.batch([
		db.prepare('DELETE FROM trial WHERE day < ?').bind(day),
		db
			.prepare(
				`INSERT INTO trial (day, who, n) SELECT ?1, ?2, 1
				 WHERE (SELECT coalesce(sum(n), 0) FROM trial WHERE day = ?1) < ?3
				 ON CONFLICT (day, who) DO UPDATE SET n = n + 1 WHERE n < ?4`
			)
			.bind(day, who, CAPS.trials, CAPS.trialsEach)
	]);
	if (meta.changes) return undefined;
	const mine = await db
		.prepare('SELECT n FROM trial WHERE day = ? AND who = ?')
		.bind(day, who)
		.first<number>('n');
	return (mine ?? 0) >= CAPS.trialsEach
		? say('You have tried {n} rooms today. Sign in to keep one.', { n: CAPS.trialsEach })
		: say('All of today’s rooms to try are taken. Sign in, or come back tomorrow.');
}
