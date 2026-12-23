import { describe, expect, it } from 'vitest';
import { CAPS } from './caps';
import { Pace } from './pace';

describe('a connection', () => {
	it('may send a burst and then so much a second', () => {
		const [pace, ws, other] = [new Pace(), {}, {}];
		for (let i = 0; i < CAPS.burst; i++) expect(pace.allows(ws, 'x', 0)).toBe(true);
		expect(pace.allows(ws, 'x', 0)).toBe(false);
		expect(pace.allows(other, 'x', 0)).toBe(true);
		for (let i = 0; i < CAPS.perSecond; i++) expect(pace.allows(ws, 'x', 1000)).toBe(true);
		expect(pace.allows(ws, 'x', 1000)).toBe(false);
	});

	it('may drag two things at ten a second for an hour', () => {
		const [pace, ws] = [new Pace(), {}];
		for (let at = 0; at < 3_600_000; at += 50) expect(pace.allows(ws, 'x', at)).toBe(true);
	});

	it('may not send one message that is too long', () => {
		const pace = new Pace();
		expect(pace.allows({}, 'x'.repeat(CAPS.message))).toBe(true);
		expect(pace.allows({}, 'x'.repeat(CAPS.message + 1))).toBe(false);
		expect(pace.allows({}, new ArrayBuffer(CAPS.message + 1))).toBe(false);
	});
});
