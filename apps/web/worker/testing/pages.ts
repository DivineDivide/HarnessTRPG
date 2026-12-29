// Drives the real room in Cloudflare's own runtime, the way pages do.
import { apply } from 'engine/sync';
import { afterAll, beforeAll, expect } from 'vitest';
import { createTestHarness } from 'wrangler';
import millCreek from '../../../../systems/mill-creek.json';
import { fieldOf } from '../fields';
import type { Seat } from '../here';
import type { LiveMessage } from '../live';
import type {
	AboutClaude,
	ClientMessage,
	FromClaude,
	LogEntry,
	RoomView,
	ServerMessage
} from '../protocol';
import { read } from '../say';
import { strike } from '../talk';

const server = createTestHarness({
	root: import.meta.dirname,
	workers: [{ configPath: './wrangler.jsonc' }]
});
let url: URL;

/** Starts the runtime for a test file. */
export function start(): void {
	beforeAll(async () => {
		({ url } = await server.listen());
	}, 60_000);
	afterAll(() => server.close());
}

/** The link that a person gives their Claude, as the page writes it. */
export const linkTo = (room: string, key: string) => new URL(`/r/${room}#${key}`, url).href;

/** The Worker's own bindings, to ask of the database or a room what no page can. */
export const bindings = () => server.getWorker<Env>().getEnv();
/** How long an answer may take: a computer that is busy is slow, not wrong. */
const PATIENCE = 10_000;
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const watch = async (room: string) =>
	(await (await fetch(new URL(`/${room}/watch`, url))).json()) as { woke: number; rows: number };
/** What a room answers a plain request for its socket with. */
export const status = async (room: string, as = 'bob') =>
	(await fetch(new URL(`/${room}/ws?as=${as}`, url))).status;
/** Has the room's alarm go off, and waits until it has. */
export async function ring(room: string) {
	await fetch(new URL(`/${room}/ring`, url));
	await wait(500);
}
/** What Cloudflare does to a quiet room, at once. */
export const sleep = (name: string) =>
	server.getWorker().evictDurableObject('ROOMS', { name, webSockets: 'hibernate' });

/** One page: its view kept up to date by what the room sends, as the site's page does. */
export class Page {
	view!: RoomView;
	log: LogEntry[] = [];
	online: string[] = [];
	got: ServerMessage[] = [];
	pongs = 0;
	/** Why the room sent this page away for good. */
	over?: string;
	/** The code the room cut it off with. */
	closed = 0;
	private n = 0;
	private constructor(
		private readonly ws: WebSocket,
		private readonly as: string
	) {}

	static async open(room: string, as: string): Promise<Page> {
		const at = new URL(`/${room}/ws?as=${as}`, url);
		at.protocol = 'ws:';
		const page = new Page(new WebSocket(at.href), as);
		page.ws.onmessage = (e) => (e.data === 'pong' ? page.pongs++ : page.take(JSON.parse(e.data)));
		page.ws.onclose = (e) => (page.closed = e.code);
		await page.until(() => page.got.length > 0);
		return page;
	}

	private take(m: ServerMessage) {
		// A copy, or what changes later would be written over what was sent first.
		if (m.t === 'full') {
			const { view, log, online } = structuredClone(m);
			Object.assign(this, { view, log, online });
		} else if (m.t === 'change') {
			for (const op of m.ops) apply(this.view, op);
			this.log = strike([...this.log, ...m.log], m.struck);
		} else if (m.t === 'online') this.online = m.online;
		else if (m.t === 'over') this.over = read(m.why);
		this.got.push(m);
	}

	async until(ok: () => boolean) {
		for (const end = Date.now() + PATIENCE; !ok();) {
			if (Date.now() > end) throw new Error(`${this.as} waited in vain`);
			await wait(5);
		}
	}

	/** Sends one message and waits for its answer: the refusal, if any. */
	async send(m: ClientMessage | AboutClaude | { t: 'undo' } | { t: 'redo' }, more: object = {}) {
		const mid = `${this.as}-${++this.n}`;
		this.ws.send(JSON.stringify({ mid, ...m, ...more }));
		const sent = (more as { mid?: string }).mid ?? mid;
		const from = this.got.length;
		const answer = () => this.got.slice(from).find((x) => x.t === 'ack' && x.mid === sent);
		await this.until(() => !!answer());
		const { error } = answer() as { error?: Parameters<typeof read>[0] };
		return error && read(error);
	}

	thing = (name: string) => this.view.things.find((t) => t.name === name)!;
	hp = (name: string) => (fieldOf(this.thing(name), 'HP')!.value as { cur: number }).cur;
	hit = (name: string, text: string) => {
		const t = this.thing(name);
		return this.send({ t: 'field', id: t.id, field: fieldOf(t, 'HP')!.id, text });
	};
	lines = () => this.log.map((l) => `${read(l.who)}: ${read(l.text)}`);
	/** Says what this page shows. */
	sit = (seat: Seat) => this.ws.send(JSON.stringify({ seat }));
	/** Sends what the room passes on and never answers. */
	live = (m: LiveMessage) => this.ws.send(JSON.stringify(m));
	ping = () => this.ws.send('ping');
	/** The connection drops, with no word to the room first. */
	close = () => this.ws.close();
}

type Unsent<T> = T extends unknown ? Omit<T, 'mid'> : never;

/** A person's Claude, let in by its key alone. */
export class Claude {
	view!: RoomView;
	got: ServerMessage[] = [];
	closed = 0;
	private n = 0;
	private constructor(private readonly ws: WebSocket) {}

	/** Has this page make a key, and gives it. */
	static async key(page: Page): Promise<string> {
		const from = page.got.length;
		expect(await page.send({ t: 'claude', on: true })).toBeUndefined();
		return (page.got.slice(from).find((m) => m.t === 'key') as { key: string }).key;
	}

	static async open(room: string, key: string, more: Record<string, string> = {}): Promise<Claude> {
		const at = new URL(`/api/rooms/${room}/ws`, url);
		at.protocol = 'ws:';
		const headers = { Authorization: `Bearer ${key}`, ...more };
		// Node's own socket takes headers, which no browser's does.
		const Socket = WebSocket as unknown as new (at: string, more: object) => WebSocket;
		const c = new Claude(new Socket(at.href, { headers }));
		c.ws.onclose = (e) => (c.closed = e.code);
		c.ws.onmessage = (e) => {
			const m = JSON.parse(e.data) as ServerMessage;
			if (m.t === 'full') c.view = structuredClone(m.view);
			else if (m.t === 'change') for (const op of m.ops) apply(c.view, op);
			c.got.push(m);
		};
		await c.until(() => c.got.length > 0 || c.closed > 0);
		return c;
	}

	async until(ok: () => boolean) {
		for (const end = Date.now() + PATIENCE; !ok();) {
			if (Date.now() > end) throw new Error('a Claude waited in vain');
			await wait(5);
		}
	}

	get open(): boolean {
		return this.ws.readyState === WebSocket.OPEN;
	}

	/** Sends one message and gives the answer to it. */
	async ask(m: Unsent<FromClaude> | object) {
		const mid = `c-${++this.n}`;
		this.ws.send(JSON.stringify({ ...m, mid }));
		const answer = () => this.got.find((x) => 'mid' in x && x.mid === mid);
		await this.until(() => !!answer() || this.closed > 0);
		return answer() as Extract<ServerMessage, { mid: string }>;
	}

	/** The refusal, read. */
	async refused(m: Unsent<FromClaude> | object) {
		const a = await this.ask(m);
		return a?.t === 'ack' && a.error ? read(a.error) : undefined;
	}
}

let rooms = 0;
export async function room(file: object = millCreek, ends?: number) {
	const name = `room${++rooms}`;
	const body = JSON.stringify(file);
	const made = await fetch(new URL(`/${name}/make?ends=${ends ?? ''}`, url), {
		method: 'POST',
		body
	});
	expect(await made.json()).toEqual({});
	return name;
}
