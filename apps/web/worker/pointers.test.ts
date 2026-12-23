import { seatBytes, type RtcDown } from 'engine/cursor';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Pointers, type Host, type Page } from './pointers';

afterEach(() => vi.unstubAllGlobals());

/** Two pages of a room, a meter with `left` bytes, and a Realtime that says yes to everything. */
function table(left: number, keys = { CF_REALTIME_ID: 'app', CF_REALTIME_KEY: 'key' }) {
	const pages: Page[] = ['alice~1', 'bob~1'].map((who) => ({ ws: {} as WebSocket, who }));
	const told: Record<string, RtcDown[]> = { 'alice~1': [], 'bob~1': [] };
	const calls: string[] = [];
	/** A session whose page has gone answers nothing. */
	const dead = new Set<string>();
	let n = 0;
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		const at = url.split('/sessions/')[1];
		calls.push(`${init.method} ${at}`);
		if (dead.has(at.split('/')[0])) return new Promise<Response>(() => {});
		const { dataChannels = [] } = JSON.parse(String(init.body ?? '{}'));
		return Response.json({
			sessionId: `s${++n}`,
			sessionDescription: { type: 'offer', sdp: 'v=0' },
			dataChannels: dataChannels.map(() => ({ id: ++n }))
		});
	});
	const meter = {
		left,
		book: async (bytes: number) => bytes <= meter.left && !!(meter.left -= bytes)
	};
	const wakes: number[] = [];
	const at = (ws: WebSocket) => pages.find((p) => p.ws === ws);
	const pointers = new Pointers({
		env: { ...keys, METER: { idFromName: () => '', get: () => meter } } as unknown as Host['env'],
		pages: () => pages,
		keep: (ws, rtc) => void Object.assign(at(ws) ?? {}, { rtc }),
		tell: (ws, m) => void told[at(ws)!.who].push(m),
		wake: async (when) => void wakes.push(when)
	});
	const join = async (p: Page) => {
		await pointers.take(p.ws, { k: 'start' });
		await pointers.take(p.ws, { k: 'ready' });
	};
	return { pages, told, calls, dead, meter, wakes, pointers, join };
}

describe('pointers', () => {
	it('end for everyone once the month is booked up, and leave nothing open', async () => {
		const { pages, told, calls, meter, wakes, pointers, join } = table(100 * seatBytes(1));
		for (const p of pages) await join(p);
		expect(pages.map((p) => Object.keys(p.rtc!.hears))).toEqual([['bob~1'], ['alice~1']]);

		const booked = wakes.length;
		await pointers.renew();
		expect(wakes).toHaveLength(booked + 1);

		meter.left = seatBytes(1);
		calls.length = 0;
		await pointers.renew();
		expect(pages.map((p) => p.rtc)).toEqual([undefined, undefined]);
		for (const heard of Object.values(told))
			expect(heard.at(-1)).toEqual({ k: 'off', why: 'allowance' });
		expect(calls.filter((c) => c.endsWith('/datachannels/close')).length).toBeGreaterThan(1);
		// No later wake either: a room with nobody connected sleeps.
		expect(wakes).toHaveLength(booked + 1);
	});

	it('of a page that left are gone at once, though its connection never answers', async () => {
		const { pages, told, calls, dead, pointers, join } = table(1e12);
		for (const p of pages) await join(p);
		const [alice, bob] = pages;
		const was = { ...alice };
		dead.add(was.rtc!.session);
		pages.shift();
		calls.length = 0;
		void pointers.left(was);
		await vi.waitFor(
			() => expect(told['bob~1'].at(-1)).toEqual({ k: 'gone', who: 'alice~1' }),
			200
		);
		expect(bob.rtc!.hears).toEqual({});
		// Both are closed all the same: a page may only pretend to be gone, and hear on.
		expect(calls.sort()).toEqual(
			[was.rtc!.session, bob.rtc!.session].map((s) => `PUT ${s}/datachannels/close`).sort()
		);
	});

	it('never ask Realtime for anything that is not booked, or without a key', async () => {
		const full = table(seatBytes(0) - 1);
		await full.join(full.pages[0]);
		expect(full.told['alice~1']).toEqual([{ k: 'off', why: 'allowance' }]);
		expect(full.calls).toEqual([]);

		const none = table(1e12, { CF_REALTIME_ID: '', CF_REALTIME_KEY: '' });
		await none.join(none.pages[0]);
		expect(none.told['alice~1']).toEqual([{ k: 'off', why: 'unavailable' }]);
		expect(none.calls).toEqual([]);
	});
});
