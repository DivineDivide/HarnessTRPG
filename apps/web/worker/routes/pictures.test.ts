import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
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
		const request = new Request(new URL('/api/pictures', url), { method: 'POST', body: PNG });
		const who = { id: 'g', name: 'Guest', guest: true } as const;
		const refused = await pictures(request, {} as Env, { path: '/api/pictures', who });
		expect(refused?.status).toBe(403);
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
		expect(full[0]).toMatchObject({ status: 413, error: 'Your pictures are full.' });
		const mine = sent.findIndex((s) => s.status === 200);
		expect(await post('carol', big(mine))).toMatchObject({ status: 200 });
		expect(await post('dave', big(0))).toMatchObject({ status: 200 });
	});
});
