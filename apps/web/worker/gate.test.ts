import { describe, expect, it } from 'vitest';
import { CAPS } from './caps';
import { gate } from './gate';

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

	it('refuses what is too big, or won’t say how big it is', () => {
		const from = { Origin: SITE };
		expect(ask('POST', { ...from, 'Content-Length': '2' }, '{}')).toBeUndefined();
		expect(ask('POST', { ...from, 'Content-Length': `${CAPS.request + 1}` }, '{}')).toBe(413);
		expect(ask('POST', from, '{}')).toBe(413);
	});
});
