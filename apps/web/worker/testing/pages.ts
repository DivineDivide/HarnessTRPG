// Drives the real room in Cloudflare's own runtime, the way pages do.
import { apply } from 'engine/sync';
import { afterAll, beforeAll, expect } from 'vitest';
import { createTestHarness } from 'wrangler';
import millCreek from '../../../../systems/mill-creek.json';
import { fieldOf } from '../fields';
import type { Seat } from '../here';
import type { LiveMessage } from '../live';
import type { ClientMessage, LogEntry, RoomView, ServerMessage } from '../protocol';
import { read } from '../say';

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

/** The Worker's own bindings, to ask of the database or a room what no page can. */
export const bindings = () => server.getWorker<Env>().getEnv();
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
			this.log.push(...m.log);
		} else if (m.t === 'online') this.online = m.online;
		else if (m.t === 'over') this.over = read(m.why);
		this.got.push(m);
	}

	async until(ok: () => boolean) {
		for (let i = 0; !ok(); i++) {
			if (i > 400) throw new Error(`${this.as} waited in vain`);
			await wait(5);
		}
	}

	/** Sends one message and waits for its answer: the refusal, if any. */
	async send(m: ClientMessage | { t: 'undo' } | { t: 'redo' }, more: object = {}) {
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
	lines = () => this.log.map((l) => `${l.who}: ${read(l.text)}`);
	/** Says what this page shows. */
	sit = (seat: Seat) => this.ws.send(JSON.stringify({ seat }));
	/** Sends what the room passes on and never answers. */
	live = (m: LiveMessage) => this.ws.send(JSON.stringify(m));
	ping = () => this.ws.send('ping');
	/** The connection drops, with no word to the room first. */
	close = () => this.ws.close();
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
