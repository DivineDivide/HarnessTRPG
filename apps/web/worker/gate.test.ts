import { describe, expect, it } from 'vitest';
import { CAPS } from './caps';
import { gate } from './gate';
import { claudeKey, hash, vouched } from './identity';
import type { Account } from './site';

const SITE = 'https://trpg.example';
const ask = (method: string, headers: Record<string, string>, body?: string) =>
	gate(new Request(`${SITE}/api/rooms`, { method, headers, body }), false)?.status;

describe('the gate', () => {
	it('lets anyone read, and only the site’s own pages change', () => {
		expect(ask('GET', {})).toBeUndefined();
		for (const method of ['POST', 'PATCH', 'DELETE']) {
			expect(ask(method, { Origin: SITE })).toBeUndefined();
			for (const from of [
				'https://evil.example',
				'https://a.trpg.example',
				'http://trpg.example',
				'null'
			])
				expect(ask(method, { Origin: from }), from).toBe(403);
			expect(ask(method, {}), 'no origin').toBe(403);
		}
	});

	it('opens a socket for no other site', () => {
		expect(ask('GET', { Upgrade: 'websocket', Origin: SITE })).toBeUndefined();
		expect(ask('GET', { Upgrade: 'websocket', Origin: 'https://evil.example' })).toBe(403);
		expect(ask('GET', { Upgrade: 'websocket' })).toBe(403);
	});

	it('lets a key in to a room’s socket, and nowhere else', async () => {
		const KEY = 'a1'.repeat(32);
		const asks = (path: string, headers: Record<string, string>, method = 'GET') =>
			new Request(SITE + path, { method, headers });
		const keyed = { Upgrade: 'websocket', Authorization: `Bearer ${KEY}` };
		const ws = '/api/rooms/ab12cd34/ws';
		expect(gate(asks(ws, keyed), false)).toBeUndefined();
		expect(claudeKey(asks(ws, keyed))).toBe(KEY);
		const passed = (r: Request) => [gate(r, false) === undefined, claudeKey(r)];
		for (const [why, r] of Object.entries({
			'from another site': asks(ws, { ...keyed, Origin: 'https://evil.example' }),
			'from a page without a site': asks(ws, { ...keyed, Origin: 'null' }),
			'another address': asks('/api/rooms', keyed),
			'one hidden in it': asks('/api/systems?x=/api/rooms/ab12cd34/ws', keyed),
			'half a key': asks(ws, { ...keyed, Authorization: `Bearer ${KEY.slice(2)}` }),
			'a change': asks('/api/rooms/ab12cd34', { Authorization: keyed.Authorization }, 'DELETE')
		}))
			expect(passed(r), why).toEqual([false, undefined]);
		// This site's own page is let in, as its cookie says and not by a key.
		expect(passed(asks(ws, { ...keyed, Origin: SITE }))).toEqual([true, undefined]);
	});

	it('names to the room a person or a key, never what the request says of itself', async () => {
		const headers = {
			'x-person': 'gina',
			'x-key': 'forged',
			'x-guest': 'no',
			Cookie: 'a=b',
			Authorization: 'Bearer x'
		};
		const said = async (who: Account | null, key?: string) =>
			Object.fromEntries((await vouched(new Request(SITE, { headers }), who, key)).headers);
		expect(await said({ id: 'bob', name: 'Bób', guest: true })).toEqual({
			'x-person': 'bob',
			'x-name': 'B%C3%B3b',
			'x-guest': 'yes'
		});
		expect(await said({ id: 'bob', name: 'Bob' }, 'k')).toEqual({ 'x-key': await hash('k') });
		expect(await said(null)).toEqual({});
	});

	it('refuses what is too big, or won’t say how big it is', () => {
		const from = { Origin: SITE };
		expect(ask('POST', { ...from, 'Content-Length': '2' }, '{}')).toBeUndefined();
		expect(ask('POST', { ...from, 'Content-Length': `${CAPS.request + 1}` }, '{}')).toBe(413);
		expect(ask('POST', from, '{}')).toBe(413);
	});
});
