import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { endSession, fromGoogle, hash, signIn, startSession, whoAsks } from './identity';
import { bindings, start } from './testing/pages';
import type { Optional } from './site';

start();

const SITE = 'our-site.apps.googleusercontent.com';
const google = await generateKeyPair('RS256');
const stranger = await generateKeyPair('RS256');
const keys = createLocalJWKSet({
	keys: [{ ...(await exportJWK(google.publicKey)), alg: 'RS256' }]
});

const HOUR = 3600;
const now = () => Math.floor(Date.now() / 1000);
/** A token as Google gives one, but for what a test changes. */
const token = (more: Record<string, unknown> = {}, key = google.privateKey) =>
	new SignJWT({
		iss: 'https://accounts.google.com',
		aud: SITE,
		sub: '1234567890',
		exp: now() + HOUR,
		given_name: 'Gina',
		email: 'Gina@Example.com',
		email_verified: true,
		...more
	})
		.setProtectedHeader({ alg: 'RS256' })
		.sign(key);

describe('a token from Google', () => {
	it('names the person it was given to', async () => {
		const gina = { sub: '1234567890', name: 'Gina', email: 'gina@example.com' };
		expect(await fromGoogle(await token(), SITE, keys)).toEqual(gina);
		expect(await fromGoogle(await token({ iss: 'accounts.google.com' }), SITE, keys)).toEqual(gina);
	});

	it.each([
		['made for another site', () => token({ aud: 'another-site' })],
		['signed by another key', () => token({}, stranger.privateKey)],
		['from another issuer', () => token({ iss: 'https://accounts.example.com' })],
		['that has expired', () => token({ exp: now() - HOUR })],
		['with no end', () => token({ exp: undefined })],
		['that names nobody', () => token({ sub: undefined })],
		['that is no token', async () => 'made.up.token'],
		[
			'that nobody signed',
			async () => {
				const [, body] = (await token()).split('.');
				return `${btoa('{"alg":"none"}').replaceAll('=', '')}.${body}.`;
			}
		],
		[
			'signed with the public key as if it were a password',
			async () => {
				const secret = new TextEncoder().encode(JSON.stringify(await exportJWK(google.publicKey)));
				return new SignJWT({ iss: 'https://accounts.google.com', aud: SITE, sub: '1' })
					.setProtectedHeader({ alg: 'HS256' })
					.setExpirationTime('1h')
					.sign(secret);
			}
		]
	])('is refused when it is one %s', async (_, make) => {
		expect(await fromGoogle(await make(), SITE, keys)).toBeNull();
	});

	it('is refused by a site that has no client id', async () => {
		expect(await fromGoogle(await token({ aud: '' }), '', keys)).toBeNull();
	});

	it('proves an address only when Google has checked it', async () => {
		const known = await fromGoogle(await token({ email_verified: false }), SITE, keys);
		expect(known?.email).toBeUndefined();
	});
});

describe('a session', () => {
	let env: Env & Optional;
	beforeAll(async () => {
		env = { ...(await bindings()), GOOGLE_CLIENT_ID: SITE as Env['GOOGLE_CLIENT_ID'] };
	});
	const asking = (cookie?: string) =>
		new Request('https://trpg.example/api/me', {
			headers: cookie ? { Cookie: `other=1; ${cookie.split(';')[0]}` } : {}
		});
	const who = async (cookie?: string, more: Optional = {}) =>
		whoAsks(asking(cookie), { ...env, ...more });

	it('knows whoever signed in, by an id of our own and never their address', async () => {
		const cookie = (await signIn(await token(), env, keys))!;
		expect(cookie).toMatch(
			/^__Host-session=[0-9a-f]{64}; Path=\/; Max-Age=25\d{5}; HttpOnly; Secure; SameSite=Lax$/
		);
		const gina = (await who(cookie))!;
		expect(gina).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), name: 'Gina' });
		const db = env.ACCOUNTS;
		const kept = JSON.stringify([
			(await db.prepare('SELECT * FROM person').all()).results,
			(await db.prepare('SELECT * FROM session').all()).results
		]);
		const key = /=([0-9a-f]+)/.exec(cookie)![1];
		for (const secret of [
			'1234567890',
			'example.com',
			'Example.com',
			await hash('gina@example.com'),
			key
		])
			expect(kept).not.toContain(secret);
	});

	it('finds the same person next time, under the name they chose', async () => {
		const first = (await who((await signIn(await token(), env, keys))!))!;
		await env.ACCOUNTS.prepare("UPDATE person SET name = 'G' WHERE id = ?").bind(first.id).run();
		const again = await who((await signIn(await token(), env, keys))!);
		expect(again).toEqual({ id: first.id, name: 'G' });
		const other = await who((await signIn(await token({ sub: '99' }), env, keys))!);
		expect(other!.id).not.toBe(first.id);
	});

	it('refuses no cookie, a made-up one, an ended one and one signed out of', async () => {
		expect(await who()).toBeNull();
		expect(await who(`__Host-session=${'0'.repeat(64)}`)).toBeNull();
		expect(await who("__Host-session=' OR 1=1 --")).toBeNull();
		const { id } = (await who((await signIn(await token(), env, keys))!))!;
		expect(await who(await startSession(env, id, Date.now() - 1))).toBeNull();
		const cookie = await startSession(env, id, Date.now() + 60_000);
		expect((await who(cookie))!.id).toBe(id);
		expect(await endSession(asking(cookie), env)).toContain('Max-Age=0');
		expect(await who(cookie)).toBeNull();
	});

	it('takes no name from the address', async () => {
		expect(await whoAsks(new Request('https://trpg.example/api/me?as=alice'), env)).toBeNull();
	});

	it('is an admin’s only while the site lists their address', async () => {
		const listed = { ADMIN_EMAILS: 'someone@example.com, GINA@example.com' };
		const plain = (await signIn(await token(), env, keys))!;
		expect((await who(plain, listed))!.admin).toBeUndefined();
		const cookie = (await signIn(await token(), { ...env, ...listed }, keys))!;
		expect((await who(cookie, listed))!.admin).toBe(true);
		expect((await who(cookie))!.admin).toBeUndefined();
		expect((await who(cookie, { ADMIN_EMAILS: 'someone@example.com' }))!.admin).toBeUndefined();
		const unproven = await token({ email_verified: false });
		const no = (await signIn(unproven, { ...env, ...listed }, keys))!;
		expect((await who(no, listed))!.admin).toBeUndefined();
	});
});
