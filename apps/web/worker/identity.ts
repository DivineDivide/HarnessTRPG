import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { CAPS, DAY } from './caps';
import { database } from './database';
import type { Account, Optional } from './site';

/**
 * Whether the page may say who it is, as ?as=alice. Only the dev server swaps modules, so this is
 * off in every build; `import.meta.env.DEV` stays on in one made with NODE_ENV=development.
 */
export const TEST_ACCOUNTS = !!import.meta.hot;
/** A test account's name. */
const PERSON = /^[a-z][a-z0-9-]{0,19}$/;

const COOKIE = '__Host-session';
const GOOGLE = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hash(text: string): Promise<string> {
	return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

const admins = (env: Optional) =>
	Promise.all(
		(env.ADMIN_EMAILS ?? '')
			.split(',')
			.map((e) => e.trim().toLowerCase())
			.filter(Boolean)
			.map(hash)
	);

const keyIn = (request: Request) =>
	new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(
		request.headers.get('Cookie') ?? ''
	)?.[1];

/** 32 random bytes as text, for a secret that lets someone in. */
export const newKey = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/**
 * The key a person's Claude opens a room's socket with; nothing else on the site takes one. No page
 * of another site can use this way in: a browser lets no script give a socket a header, and it
 * names the site a request comes from, with which a key counts for nothing.
 */
export function claudeKey(request: Request): string | undefined {
	const { headers } = request;
	if (headers.get('Origin') !== null || headers.get('Upgrade') !== 'websocket') return undefined;
	if (!/^\/api\/rooms\/[a-z0-9]+\/ws$/.test(new URL(request.url).pathname)) return undefined;
	return /^Bearer ([0-9a-f]{64})$/.exec(headers.get('Authorization') ?? '')?.[1];
}

/** The request as the room takes it, naming a person or the hash of a key, never both. */
export async function vouched(request: Request, who: Account | null, key?: string) {
	const headers = new Headers(request.headers);
	for (const name of ['x-person', 'x-name', 'x-guest', 'x-key', 'Authorization', 'Cookie'])
		headers.delete(name);
	if (key) headers.set('x-key', await hash(key));
	else if (who) {
		headers.set('x-person', who.id);
		// A header holds plain letters only, and names come in every script.
		headers.set('x-name', encodeURIComponent(who.name));
		headers.set('x-guest', who.guest ? 'yes' : 'no');
	}
	return new Request(request, { headers });
}

/** Who is asking, by the session their cookie names. */
export async function whoAsks(request: Request, env: Env & Optional): Promise<Account | null> {
	const as = TEST_ACCOUNTS && new URL(request.url).searchParams.get('as');
	if (as && PERSON.test(as)) return { id: as, name: as.charAt(0).toUpperCase() + as.slice(1) };
	const key = keyIn(request);
	if (!key) return null;
	const db = await database(env);
	const row = await db
		.prepare(
			`SELECT p.id, p.name, p.google, s.admin FROM session s JOIN person p ON p.id = s.person
			 WHERE s.hash = ? AND s.ends > ?`
		)
		.bind(await hash(key), Date.now())
		.first<{ id: string; name: string; google: string | null; admin: string | null }>();
	if (!row) return null;
	return {
		id: row.id,
		name: row.name,
		...(!row.google && { guest: true }),
		// Asked each time, so whoever leaves the list is no admin from that moment.
		...(row.admin && (await admins(env)).includes(row.admin) && { admin: true })
	};
}

const cookie = (key: string, seconds: number) =>
	`${COOKIE}=${key}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

/** Starts a session and gives the cookie that names it. Only its hash is kept. */
export async function startSession(
	env: Env,
	person: string,
	ends: number,
	admin: string | null = null
): Promise<string> {
	const key = newKey();
	const db = await database(env);
	await db.batch([
		db.prepare('DELETE FROM session WHERE ends <= ?').bind(Date.now()),
		db
			.prepare('INSERT INTO session (hash, person, admin, ends) VALUES (?, ?, ?, ?)')
			.bind(await hash(key), person, admin, ends)
	]);
	return cookie(key, Math.floor((ends - Date.now()) / 1000));
}

/** Ends the session on the server, and gives the cookie that clears the browser's. */
export async function endSession(request: Request, env: Env): Promise<string> {
	const key = keyIn(request);
	if (key) {
		const db = await database(env);
		await db
			.prepare('DELETE FROM session WHERE hash = ?')
			.bind(await hash(key))
			.run();
	}
	return cookie('', 0);
}

/** What Google says of someone, or null for a token it didn't give this site, or not lately. */
export async function fromGoogle(token: string, site: string, keys: JWTVerifyGetKey) {
	// Unset, jose would skip the check and take a token made for any site.
	if (!site) return null;
	try {
		const { payload } = await jwtVerify(token, keys, {
			issuer: ['https://accounts.google.com', 'accounts.google.com'],
			audience: site,
			algorithms: ['RS256'],
			requiredClaims: ['sub', 'exp']
		});
		return {
			sub: payload.sub!,
			name: cleanPerson(payload.given_name) ?? cleanPerson(payload.name) ?? 'Player',
			email: payload.email_verified === true ? String(payload.email).toLowerCase() : undefined
		};
	} catch {
		return null;
	}
}

/** Signs in whoever Google's token names, and gives their cookie. Tests bring their own keys. */
export async function signIn(
	token: string,
	env: Env & Optional,
	keys: JWTVerifyGetKey = GOOGLE
): Promise<string | null> {
	const known = await fromGoogle(token, env.GOOGLE_CLIENT_ID, keys);
	if (!known) return null;
	const db = await database(env);
	// Whoever comes back keeps their id and the name they chose.
	const person = await db
		.prepare(
			`INSERT INTO person (id, google, name) VALUES (?, ?, ?)
			 ON CONFLICT (google) DO UPDATE SET google = excluded.google RETURNING id`
		)
		.bind(crypto.randomUUID(), await hash(`google ${known.sub}`), known.name)
		.first<string>('id');
	const email = known.email && (await hash(known.email));
	const admin = email && (await admins(env)).includes(email) ? email : null;
	return startSession(env, person!, Date.now() + CAPS.signedIn * DAY, admin);
}

/** A name as other people will read it, or undefined when nothing is left of it. */
export function cleanPerson(name: unknown): string | undefined {
	if (typeof name !== 'string') return undefined;
	// Letters that turn the reading direction would rewrite the line around the name.
	const plain = name.replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').trim();
	return [...plain].slice(0, CAPS.name).join('') || undefined;
}
