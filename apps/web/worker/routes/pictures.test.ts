import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { Account, Pictures } from '../site';
import { EACH_KEEPS, kindOf, pictures } from './pictures';

const server = createTestHarness({
	root: join(import.meta.dirname, '../testing'),
	workers: [{ configPath: './pictures.jsonc' }]
});
let url: URL;
beforeAll(async () => {
	({ url } = await server.listen());
}, 60_000);
afterAll(() => server.close());

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const PNG = '\x89PNG\r\n\x1a\n';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
const post = async (as: string, body: BodyInit, type = 'image/png') => {
	const to = new URL(`/api/pictures${as && `?as=${as}`}`, url);
	const r = await fetch(to, { method: 'POST', body, headers: { 'content-type': type } });
	return { status: r.status, ...((await r.json()) as { address?: string; error?: string }) };
};
const kept = async () => (await fetch(new URL('/kept', url))).json();
const list = async (as: string) => {
	const r = await fetch(new URL(`/api/pictures?as=${as}`, url));
	expect(r.headers.get('cache-control')).toBe('no-store');
	return (await r.json()) as Pictures;
};
const names = async (as: string) => (await list(as)).pictures.map((p) => p.address);
const remove = async (as: string, address: string) => {
	const r = await fetch(new URL(address + (as && `?as=${as}`), url), { method: 'DELETE' });
	return { status: r.status, body: await r.json() };
};
const served = async (address: string) => (await fetch(new URL(address, url))).status === 200;

/** The route called here on the real bindings, its store changed by `but`: what no page can do. */
async function here(
	who: Account | null,
	method: string,
	path: string,
	but: (store: R2Bucket) => Partial<R2Bucket> = () => ({}),
	body?: Uint8Array<ArrayBuffer>
) {
	const { ACCOUNTS, PICTURES } = await server.getWorker<Env>().getEnv();
	const { get, head, put, delete: gone } = PICTURES;
	const store = { get, head, put, delete: gone, ...but(PICTURES) };
	const headers = { 'content-length': `${body?.length ?? 0}` };
	const request = new Request(new URL(path, url), { method, body, headers });
	return pictures(request, { ACCOUNTS, PICTURES: store } as Env, { path, who });
}

describe('what bytes are', () => {
	it('goes by the bytes', () => {
		expect(kindOf(bytes(`${PNG}…`))).toBe('png');
		expect(kindOf(bytes('RIFF\n\0\0\0WEBPVP8 '))).toBe('webp');
		expect(kindOf(bytes('\xff\xd8\xff\xe0'))).toBe('jpg');
		expect(kindOf(bytes('GIF89a'))).toBe('gif');
		expect(kindOf(bytes(`<?xml version="1.0"?>\n${SVG}`))).toBe('svg');
		for (const not of ['', '%PDF-1.7', '<html><svg></svg></html>', 'RIFF\n\0\0\0WAVEfmt ', '\xff'])
			expect(kindOf(bytes(not))).toBeUndefined();
	});
});

describe('/api/pictures', () => {
	it('keeps one picture once, whoever sends it, and shows it to anyone', async () => {
		const before = (await kept()) as number;
		const sent = await post('alice', bytes(`${PNG}mill`), 'text/html');
		expect(sent.address).toMatch(/^\/api\/pictures\/[0-9a-f]{64}\.png$/);
		expect((await post('alice', bytes(`${PNG}mill`))).address).toBe(sent.address);
		expect((await post('bob', bytes(`${PNG}mill`))).address).toBe(sent.address);
		expect(await kept()).toBe(before + 1);
		const got = await fetch(new URL(sent.address!, url));
		expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes(`${PNG}mill`));
		expect(got.headers.get('content-type')).toBe('image/png');
		expect(got.headers.get('x-content-type-options')).toBe('nosniff');
		expect(got.headers.get('cache-control')).toContain('immutable');
	});

	it('lets nothing in an SVG run when its address is opened', async () => {
		const { address } = await post('alice', SVG);
		const got = await fetch(new URL(address!, url));
		expect(got.headers.get('content-type')).toBe('image/svg+xml');
		const policy = got.headers.get('content-security-policy');
		expect(policy).toMatch(/default-src 'none'.*sandbox$/);
		expect(policy).not.toMatch(/script-src|allow-scripts/);
	});

	it('refuses nobody’s, what is no picture, and what is too big', async () => {
		expect(await post('', bytes(PNG))).toMatchObject({ status: 401 });
		expect(await post('alice', '%PDF-1.7')).toMatchObject({
			status: 415,
			error: 'That is not a picture.'
		});
		expect(await post('alice', new Uint8Array(4_000_001))).toMatchObject({ status: 413 });
		const missing = new URL(`/api/pictures/${'0'.repeat(64)}.png`, url);
		expect((await fetch(missing)).status).toBe(404);
	});

	it('takes none from a guest, whose pictures nothing would free', async () => {
		const guest = { id: 'g', name: 'Guest', guest: true } as const;
		const sent = await here(guest, 'POST', '/api/pictures', undefined, bytes(PNG));
		expect(sent?.status).toBe(403);
	});

	it('is full at 50 MB each, even for pictures sent at once', async () => {
		const big = (n: number) => {
			const all = new Uint8Array(4_000_000);
			all.set(bytes(`${PNG}${n}`));
			return all;
		};
		const sent = await Promise.all(Array.from({ length: 14 }, (_, n) => post('carol', big(n))));
		const full = sent.filter((s) => s.status !== 200);
		expect(sent.length - full.length).toBe(Math.floor(EACH_KEEPS / 4_000_000));
		expect(full[0]).toMatchObject({
			status: 413,
			error: 'Your pictures are full. Remove some in the lobby.'
		});
		const mine = sent.findIndex((s) => s.status === 200);
		expect(await post('carol', big(mine))).toMatchObject({ status: 200 });
		expect(await post('dave', big(0))).toMatchObject({ status: 200 });

		const refused = big(sent.indexOf(full[0]));
		expect((await remove('carol', sent[mine].address!)).status).toBe(200);
		expect(await post('carol', refused)).toMatchObject({ status: 200 });
		expect((await list('carol')).bytes).toBe(48_000_000);
	});
});

describe('the pictures a person sent', () => {
	const send = async (as: string, what: string) => (await post(as, bytes(PNG + what))).address!;

	it('are listed to them alone, and stored until nobody counts them', async () => {
		const shared = await send('fern', 'a mill that both of them like');
		expect(await send('gus', 'a mill that both of them like')).toBe(shared);
		const [ferns, guss] = [await send('fern', 'a fern'), await send('gus', 'a goose')];
		expect(await list('fern')).toEqual({
			pictures: [
				{ name: shared.split('/').at(-1), address: shared, bytes: 37 },
				{ name: ferns.split('/').at(-1), address: ferns, bytes: 14 }
			],
			bytes: 51,
			most: EACH_KEEPS
		});
		expect(await names('gus')).toEqual([shared, guss]);

		expect(await remove('fern', shared)).toEqual({ status: 200, body: {} });
		expect(await names('fern')).toEqual([ferns]);
		expect(await names('gus')).toEqual([shared, guss]);
		expect(await served(shared)).toBe(true);
		expect((await remove('gus', shared)).status).toBe(200);
		expect(await served(shared)).toBe(false);
		expect(await names('gus')).toEqual([guss]);
		expect(await send('fern', 'a mill that both of them like')).toBe(shared);
		expect(await served(shared)).toBe(true);
	});

	it('are nobody else’s to list or remove, or to learn of', async () => {
		const [hers, none] = [await send('hana', 'a secret'), `/api/pictures/${'0'.repeat(64)}.png`];
		const missing = await remove('ivo', none);
		expect(missing).toMatchObject({ status: 404, body: { error: 'There is no such picture.' } });
		expect(await remove('ivo', hers)).toEqual(missing);
		expect(await list('ivo')).toEqual({ pictures: [], bytes: 0, most: EACH_KEEPS });

		const guest = { id: 'hana', name: 'Guest', guest: true } as const;
		for (const [who, status] of [
			[null, 401],
			[guest, 403]
		] as const) {
			const sent = await here(who, 'POST', '/api/pictures', undefined, bytes(PNG));
			const refusal = await sent!.json();
			for (const [method, path] of [
				['GET', '/api/pictures'],
				['DELETE', hers],
				['DELETE', none]
			]) {
				const refused = await here(who, method, path);
				expect(refused?.status, `${method} ${path}`).toBe(status);
				expect(await refused?.json()).toEqual(refusal);
			}
		}
		expect(await names('hana')).toEqual([hers]);
		expect(await served(hers)).toBe(true);
	});

	const named = (id: string) => ({ id, name: id });

	it('stay stored for whoever sends one while its last owner removes it', async () => {
		for (const when of ['before', 'after']) {
			const address = await send('jo', when);
			let busy = true;
			const removed = await here(named('jo'), 'DELETE', address, (store) => ({
				// R2 refuses a second write of one name within a second. The local one never does.
				async put(name: string, body: ArrayBuffer) {
					const refused = busy;
					busy = false;
					if (refused) throw new Error('put: too many requests (10058)');
					return (await store.put(name, body))!;
				},
				async delete(name) {
					if (when === 'before') await send('kit', when);
					await store.delete(name);
					if (when === 'after') await send('kit', when);
				}
			}));
			expect(removed?.status).toBe(200);
			expect(await names('jo')).toEqual([]);
			expect(await names('kit')).toContain(address);
			expect(await served(address), when).toBe(true);
		}
	});

	it('are not stored for nobody when removed before they are stored', async () => {
		let address = '';
		const sent = await here(
			named('kay'),
			'POST',
			'/api/pictures',
			(store) => ({
				async put(name: string, body: ArrayBuffer) {
					address = `/api/pictures/${name}`;
					expect((await remove('kay', address)).status).toBe(200);
					return (await store.put(name, body))!;
				}
			}),
			bytes(`${PNG}gone at once`)
		);
		expect(sent?.status).toBe(200);
		expect(await names('kay')).toEqual([]);
		expect(await served(address)).toBe(false);
	});

	it('go when everyone removes one at once', async () => {
		const all = ['lea', 'max', 'nia', 'oto'];
		const [address] = await Promise.all(all.map((as) => send(as, 'everyone’s')));
		const removed = await Promise.all([...all, 'lea'].map((as) => remove(as, address)));
		expect(removed.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 404]);
		expect(await served(address)).toBe(false);
	});

	it('stay theirs to remove again when it goes wrong halfway', async () => {
		const address = await send('lou', 'stuck');
		const failing = here(named('lou'), 'DELETE', address, (store) => ({
			async delete(name) {
				await store.delete(name);
				throw new Error('cut off');
			}
		}));
		await expect(failing).rejects.toThrow('cut off');
		expect(await names('lou')).toEqual([address]);
		expect((await remove('lou', address)).status).toBe(200);
		expect(await names('lou')).toEqual([]);
		expect(await served(address)).toBe(false);
	});

	it('are not stored for nobody when sent again while they are removed', async () => {
		const address = await send('mia', 'back and forth');
		let again = true;
		const removed = await here(named('mia'), 'DELETE', address, (store) => ({
			async delete(name) {
				await store.delete(name);
				if (again) await send('mia', 'back and forth');
				again = false;
			}
		}));
		expect(removed?.status).toBe(200);
		expect(await names('mia')).toEqual([]);
		expect(await served(address)).toBe(false);
	});
});
