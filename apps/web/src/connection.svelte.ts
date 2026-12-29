import type { RtcUp } from 'engine/cursor';
import { apply } from 'engine/sync';
import type { Seat } from '../worker/here';
import type { LiveMessage } from '../worker/live';
import type {
	AboutClaude,
	ClientMessage,
	LogEntry,
	RoomView,
	Sent,
	ServerMessage
} from '../worker/protocol';
import { say, type Words } from '../worker/say';
import { strike } from '../worker/talk';
import { asked } from './accounts';

const LOG_KEPT = 500;
const PING_MS = 30_000;
/** A connection that hasn't answered a ping by then is gone, whatever the browser believes. */
const PONG_MS = 10_000;
const RETRY_MS = { first: 500, most: 10_000 };
const AWAY = say('The room is not connected. Try again in a moment.');

/** Gone is for good. Out is until this person signs in. */
export type Status = 'joining' | 'open' | 'offline' | 'gone' | 'out';
export type Line = LogEntry & { n: number };
type Message = ClientMessage | AboutClaude | { t: 'undo' } | { t: 'redo' };

/** The room's socket. It comes back by itself, and sends again what the room never answered. */
export class Connection {
	view = $state<RoomView | null>(null);
	log = $state.raw<Line[]>([]);
	online = $state.raw<string[]>([]);
	status = $state<Status>('joining');
	/** Why the room is gone. */
	over = $state.raw<Words>('');
	/** How many changes the room hasn't answered yet. */
	unsent = $state(0);
	/** Goes up on every answer, a refusal too, so a typed value falls back to the real one. */
	answers = $state(0);
	onMessage: (m: ServerMessage) => void = () => {};
	/** Something this person should read. */
	onNotice: (words: Words) => void = () => {};

	private ws: WebSocket | null = null;
	/** Changes the room hasn't answered, in order. */
	private waiting: Sent[] = [];
	/** Who waits to hear what came of what they asked. */
	private readonly asking = new Map<string, (error?: Words) => void>();
	private tries = 0;
	private lines = 0;
	private retry: ReturnType<typeof setTimeout> | undefined;
	private pong: ReturnType<typeof setTimeout> | undefined;
	private readonly beat = setInterval(() => this.ping(), PING_MS);
	private readonly url: string;

	constructor(room: string) {
		const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
		this.url = `${scheme}://${location.host}${asked(`/api/rooms/${room}/ws`)}`;
		document.addEventListener('visibilitychange', this.back);
		addEventListener('online', this.back);
		addEventListener('beforeunload', this.leaving);
		addEventListener('pagehide', this.gone);
		addEventListener('pageshow', this.back);
		this.connect();
	}

	private connect(): void {
		clearTimeout(this.retry);
		this.retry = undefined;
		const ws = new WebSocket(this.url);
		this.ws = ws;
		ws.onmessage = (e) => {
			clearTimeout(this.pong);
			if (e.data !== 'pong') this.receive(JSON.parse(e.data));
		};
		ws.onclose = () => {
			if (this.ws === ws) this.lost();
		};
	}

	private lost(): void {
		clearTimeout(this.pong);
		if (this.ws) this.ws.onclose = this.ws.onmessage = null;
		this.ws = null;
		this.status = this.view ? 'offline' : 'joining';
		const asking = [...this.asking.values()];
		this.asking.clear();
		for (const heard of asking) heard(AWAY);
		// Each return wakes the room. A tab nobody is looking at waits until somebody does.
		if (document.hidden && !this.waiting.length) return;
		const { first, most } = RETRY_MS;
		this.retry = setTimeout(() => this.connect(), Math.min(most, first * 2 ** this.tries++));
	}

	private readonly back = () => {
		if (document.hidden) return;
		this.tries = 0;
		if (this.ws?.readyState === WebSocket.OPEN) this.ping();
		else if (!this.ws) this.connect();
	};

	private readonly leaving = (e: BeforeUnloadEvent) => {
		if (this.waiting.length) e.preventDefault();
	};

	/** A browser may keep a page that was left, socket and all, and its person would seem here. */
	private readonly gone = () => {
		const { ws } = this;
		this.lost();
		clearTimeout(this.retry);
		ws?.close();
	};

	private ping(): void {
		if (this.ws?.readyState !== WebSocket.OPEN) return;
		this.ws.send('ping');
		clearTimeout(this.pong);
		this.pong = setTimeout(() => {
			this.ws?.close();
			this.lost();
		}, PONG_MS);
	}

	private receive(m: ServerMessage): void {
		if (m.t === 'full') {
			this.view = m.view;
			this.online = m.online;
			this.log = m.log.map((l) => this.numbered(l));
			this.status = 'open';
			this.tries = 0;
			for (const sent of this.waiting) {
				this.ws!.send(JSON.stringify(sent));
				sent.again = true;
			}
		} else if (m.t === 'change') {
			for (const op of m.ops) apply(this.view, op);
			if (m.log.length)
				this.log = [...this.log, ...m.log.map((l) => this.numbered(l))].slice(-LOG_KEPT);
			if (m.struck) this.log = strike(this.log, m.struck);
		} else if (m.t === 'online') {
			this.online = m.online;
		} else if (m.t === 'ack') {
			this.waiting = this.waiting.filter((w) => w.mid !== m.mid);
			this.unsent = this.waiting.length;
			const heard = this.asking.get(m.mid);
			this.asking.delete(m.mid);
			if (heard) heard(m.error);
			else if (m.error) this.onNotice(m.error);
			this.answers++;
		} else if (m.t === 'error') {
			this.onNotice(m.message);
		} else if (m.t === 'over') {
			this.over = m.why;
			this.status = m.signIn ? 'out' : 'gone';
			this.close();
		}
		this.onMessage(m);
	}

	/** Numbered here, since a number from the room would tell of lines kept from this person. */
	private numbered = (l: LogEntry): Line => ({ ...l, n: ++this.lines });

	/** Sends a change. While the room is away it waits, and goes once the room is back. */
	send(m: Message): void {
		const sent: Sent = { ...m, mid: crypto.randomUUID() };
		if (this.status === 'open') {
			this.ws!.send(JSON.stringify(sent));
			sent.again = true;
		}
		this.waiting.push(sent);
		this.unsent = this.waiting.length;
	}

	/** Tells the others what is happening this moment, if there is a room to tell. */
	live(m: LiveMessage): void {
		this.now(m);
	}

	/** Tells the room what this page shows. */
	sit(seat: Seat): void {
		this.now({ seat });
	}

	/** Asks the room about this page's connection for pointers. */
	rtc(rtc: RtcUp): void {
		this.now({ rtc });
	}

	private now(m: object): void {
		if (this.status === 'open') this.ws!.send(JSON.stringify(m));
	}

	/**
	 * Sends what means something only now, such as a roll: never kept for later. `heard` is told what
	 * came of it, in place of the notice that a refusal would be.
	 */
	ask(m: Message, heard?: (error?: Words) => void): void {
		if (this.status !== 'open') return (heard ?? this.onNotice)(AWAY);
		const mid = crypto.randomUUID();
		if (heard) this.asking.set(mid, heard);
		this.ws!.send(JSON.stringify({ ...m, mid } satisfies Sent));
	}

	close(): void {
		clearInterval(this.beat);
		clearTimeout(this.retry);
		clearTimeout(this.pong);
		document.removeEventListener('visibilitychange', this.back);
		removeEventListener('online', this.back);
		removeEventListener('beforeunload', this.leaving);
		removeEventListener('pagehide', this.gone);
		removeEventListener('pageshow', this.back);
		if (this.ws) this.ws.onclose = null;
		this.ws?.close();
	}
}
