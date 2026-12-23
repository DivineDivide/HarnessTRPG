// Pointers go from page to page over Cloudflare Realtime. The room only connects them, books
// what they may cost, and cuts them off once the month's free allowance is booked up.
import { listenBytes, PERIOD, ROOM_MAX, seatBytes, type RtcDown, type RtcUp } from 'engine/cursor';
import { realtime, type RealtimeKeys } from './realtime';

/** One page's connection: its own channel once made, and the one it hears each other page on. */
export interface Rtc {
	session: string;
	own?: number;
	hears: Record<string, number>;
}

/** An open page. `who` names it to the others' pages, starting with its person's id. */
export interface Page {
	ws: WebSocket;
	who: string;
	rtc?: Rtc;
}

/** What it needs of its room, which keeps each `Rtc` with its socket, through a sleep. */
export interface Host {
	env: Env & RealtimeKeys;
	pages(): Page[];
	keep(ws: WebSocket, rtc: Rtc | undefined): void;
	tell(ws: WebSocket, m: RtcDown): void;
	/** Calls `renew` at this time, or sooner. */
	wake(at: number): Promise<void>;
}

export class Pointers {
	/** One step at a time, since each waits for Realtime and then rewrites what others hear. */
	private line: Promise<void> = Promise.resolve();

	constructor(private readonly host: Host) {}

	take(ws: WebSocket, m: RtcUp): Promise<void> {
		return this.queue(() => this.step(ws, m));
	}

	/** A page has gone: `page` as it was, since its socket holds nothing any more. */
	left(page: Page): Promise<void> {
		return page.rtc ? this.queue(() => this.hangUp(page)) : Promise.resolve();
	}

	/** Books the next stretch for everyone connected, or ends them all. */
	renew(): Promise<void> {
		return this.queue(async () => {
			const on = this.host.pages().filter((p) => p.rtc);
			if (!on.length) return;
			const bytes = on.reduce((n, p) => n + seatBytes(Object.keys(p.rtc!.hears).length), 0);
			if (await this.book(bytes)) await this.host.wake(Date.now() + PERIOD);
			else for (const p of on) await this.cut(p, 'allowance');
		});
	}

	private queue(step: () => Promise<void>): Promise<void> {
		return (this.line = this.line.then(step).catch((e) => console.error(e)));
	}

	private find = (ws: WebSocket) => this.host.pages().find((p) => p.ws === ws);

	/** A meter that can't answer is a no. */
	private book(bytes: number): Promise<boolean> {
		const { METER } = this.host.env;
		return METER.get(METER.idFromName('realtime'))
			.book(bytes)
			.catch(() => false);
	}

	private async step(ws: WebSocket, m: RtcUp): Promise<void> {
		const { env, tell, keep, pages } = this.host;
		const page = this.find(ws);
		if (!page) return;
		const { rtc, who } = page;
		const rt = realtime(env);
		try {
			if (m.k === 'start') {
				if (rtc) await this.hangUp(page);
				if (!env.CF_REALTIME_ID || !env.CF_REALTIME_KEY)
					return tell(ws, { k: 'off', why: 'unavailable' });
				if (pages().filter((p) => p.rtc).length >= ROOM_MAX)
					return tell(ws, { k: 'off', why: 'full' });
				if (!(await this.book(seatBytes(0)))) return tell(ws, { k: 'off', why: 'allowance' });
				const { session, offer } = await rt.open();
				keep(ws, { session, hears: {} });
				await this.host.wake(Date.now() + PERIOD);
				tell(ws, { k: 'offer', sdp: offer.sdp });
			} else if (m.k === 'answer') {
				if (rtc) await rt.answer(rtc.session, m.sdp);
			} else if (m.k === 'ready') {
				if (!rtc || rtc.own !== undefined) return;
				const others = pages().filter((p) => p.ws !== ws && p.rtc?.own !== undefined);
				if (!(await this.book(2 * others.length * listenBytes))) return this.cut(page, 'allowance');
				const own = await rt.publish(rtc.session);
				const ids = await rt.hear(
					rtc.session,
					others.map((p) => p.rtc!.session)
				);
				const hears = Object.fromEntries(others.map((p, i) => [p.who, ids[i]]));
				keep(ws, { ...rtc, own, hears });
				tell(ws, { k: 'channels', own, hears });
				for (const p of others) {
					const [id] = await rt.hear(p.rtc!.session, [rtc.session]);
					keep(p.ws, { ...p.rtc!, hears: { ...p.rtc!.hears, [who]: id } });
					tell(p.ws, { k: 'channels', hears: { [who]: id } });
				}
			} else if (m.k === 'stop') {
				if (rtc) await this.hangUp(page);
			} else {
				const fast = pages().find((p) => p.who === m.who && p.rtc);
				if (fast && rtc?.hears[m.who] !== undefined) await this.cut(fast, 'too fast');
			}
		} catch (e) {
			console.error(e);
			const now = this.find(ws);
			if (now?.rtc) await this.hangUp(now);
			tell(ws, { k: 'off', why: 'failed' });
		}
	}

	/** Ends a page's connection: its channels, and every channel that heard it. */
	private async hangUp({ ws, who, rtc }: Page): Promise<void> {
		const { env, keep, pages, tell } = this.host;
		const { session, own, hears } = rtc!;
		const closing = new Map([
			[session, [...(own === undefined ? [] : [own]), ...Object.values(hears)]]
		]);
		keep(ws, undefined);
		for (const p of pages()) {
			const id = p.rtc?.hears[who];
			if (id === undefined) continue;
			const { [who]: _, ...rest } = p.rtc!.hears;
			keep(p.ws, { ...p.rtc!, hears: rest });
			tell(p.ws, { k: 'gone', who });
			closing.set(p.rtc!.session, [id]);
		}
		// Last and all at once: a page that has gone never answers for its own.
		const rt = realtime(env);
		await Promise.all([...closing].map(([at, ids]) => rt.close(at, ids)));
	}

	private async cut(page: Page, why: 'allowance' | 'too fast'): Promise<void> {
		await this.hangUp(page);
		this.host.tell(page.ws, { k: 'off', why });
	}
}
