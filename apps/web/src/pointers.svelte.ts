import { decode, encode, Gauge, SEND_RATE, type Point, type RtcDown } from 'engine/cursor';
import { say, type Words } from '../worker/say';
import type { Connection } from './connection.svelte';

// The room connects the pages; then positions go from page to page over Cloudflare Realtime.
// Must match POINTER in worker/realtime.ts.
const POLICY = { ordered: false, maxRetransmits: 0 };
/** A hidden page keeps its connection this long, in case it is back soon. */
const LINGER_MS = 60_000;
/** A connection not made by then never will be, and its booking is better spent. */
const CONNECT_MS = 15_000;

/** What a point is measured on: a map or a sheet, whichever size its window has. */
export const surfaceOf = (window: Element): Element | null =>
	window.querySelector('.body [data-map], .body [data-surface]') ??
	window.querySelector('.body > *');

/** Everyone's pointers, over the windows that they share. */
export class Pointers {
	/** The others', by page. A person's id stands before its ~. */
	points = $state.raw<Record<string, Point>>({});
	private pc: RTCPeerConnection | null = null;
	private own: RTCDataChannel | null = null;
	private readonly ears = new Map<string, RTCDataChannel>();
	private wanted = false;
	/** The room said no, or it can't be made here: not asked for again on this connection. */
	private refused = false;
	private linger: ReturnType<typeof setTimeout> | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private seq = 0;
	private next: Point | null = null;
	private sent: Point | null = null;
	private sentAt = 0;

	constructor(
		private readonly conn: Connection,
		private readonly tell: (words: Words) => void
	) {
		document.addEventListener('visibilitychange', this.settle);
	}

	/** Whether there is anybody to see this page's pointer. */
	want(on: boolean): void {
		if (this.conn.status !== 'open') {
			// The room ended this page's connection when its socket went.
			this.hangUp();
			this.refused = false;
		}
		this.wanted = on;
		this.settle();
	}

	private readonly settle = () => {
		clearTimeout(this.linger);
		if (this.wanted && !document.hidden) this.start();
		else if (this.pc) this.linger = setTimeout(() => this.end(), this.wanted ? LINGER_MS : 0);
	};

	/** The pointer moved: shown to the others if it is over a window they may all look into. */
	from(e: PointerEvent): void {
		if (this.own?.readyState !== 'open') return;
		const window = (e.target as Element).closest?.('[data-window]') as HTMLElement | null;
		const id = window?.dataset.window ?? '';
		const { point = [], here = [] } = this.conn.view ?? {};
		const shared = point.includes(id) && here.some((h) => h.open.includes(id));
		const r = shared && surfaceOf(window!)?.getBoundingClientRect();
		if (!r || !r.width || !r.height) return this.off();
		this.move({ on: id, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
	}

	off(): void {
		if (this.sent || this.next) this.move(null);
	}

	private move(p: Point | null): void {
		this.next = p;
		if (this.timer) return;
		const wait = this.sentAt + 1000 / SEND_RATE - performance.now();
		this.timer = setTimeout(
			() => {
				this.timer = undefined;
				if (this.own?.readyState !== 'open' || (!this.next && !this.sent)) return;
				this.sent = this.next;
				this.sentAt = performance.now();
				this.own.send(encode(++this.seq, this.next));
			},
			Math.max(0, wait)
		);
	}

	private start(): void {
		if (this.pc || this.refused || typeof RTCPeerConnection === 'undefined') return;
		const pc = new RTCPeerConnection({
			iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
			bundlePolicy: 'max-bundle'
		});
		this.pc = pc;
		pc.onconnectionstatechange = () => {
			if (pc !== this.pc) return;
			if (pc.connectionState === 'connected') this.conn.rtc({ k: 'ready' });
			// Some school and office networks block it: the table goes on without pointers.
			else if (pc.connectionState === 'failed') this.fail();
		};
		setTimeout(() => {
			if (pc === this.pc && pc.connectionState !== 'connected') this.fail();
		}, CONNECT_MS);
		this.conn.rtc({ k: 'start' });
	}

	private fail(): void {
		this.end();
		this.refused = true;
	}

	private end(): void {
		this.conn.rtc({ k: 'stop' });
		this.hangUp();
	}

	private hangUp(): void {
		clearTimeout(this.linger);
		for (const ear of this.ears.values()) ear.close();
		this.ears.clear();
		this.own?.close();
		this.pc?.close();
		this.own = this.pc = null;
		this.points = {};
		this.sent = this.next = null;
	}

	stop(): void {
		document.removeEventListener('visibilitychange', this.settle);
		clearTimeout(this.timer);
		this.hangUp();
	}

	/** What the room says of this page's connection. */
	async take(m: RtcDown): Promise<void> {
		const { pc } = this;
		if (m.k === 'off') {
			this.hangUp();
			this.refused = true;
			if (m.why === 'allowance')
				this.tell(say('Pointers are off: this month’s free allowance for them is used up.'));
		} else if (m.k === 'gone') {
			this.ears.get(m.who)?.close();
			this.ears.delete(m.who);
			this.unpoint(m.who);
		} else if (!pc) return;
		else if (m.k === 'offer') {
			try {
				await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
				await pc.setLocalDescription(await pc.createAnswer());
				this.conn.rtc({ k: 'answer', sdp: pc.localDescription!.sdp });
			} catch {
				this.fail();
			}
		} else {
			if (m.own !== undefined)
				this.own = pc.createDataChannel('pointer', { negotiated: true, id: m.own, ...POLICY });
			for (const [who, id] of Object.entries(m.hears)) this.hear(pc, who, id);
		}
	}

	private hear(pc: RTCPeerConnection, who: string, id: number): void {
		this.ears.get(who)?.close();
		const ear = pc.createDataChannel('pointer', { negotiated: true, id, ...POLICY });
		ear.binaryType = 'arraybuffer';
		const gauge = new Gauge();
		let last = -1;
		ear.onmessage = (e) => {
			// Faster than what the room books for: it cuts them off for everyone.
			if (!gauge.ok(performance.now())) {
				this.conn.rtc({ k: 'drop', who });
				ear.close();
				this.ears.delete(who);
				return this.unpoint(who);
			}
			const m = decode(e.data);
			if (!m || m.seq <= last) return;
			last = m.seq;
			if (m.at) this.points = { ...this.points, [who]: m.at };
			else this.unpoint(who);
		};
		this.ears.set(who, ear);
	}

	private unpoint(who: string): void {
		const { [who]: _, ...rest } = this.points;
		this.points = rest;
	}
}
