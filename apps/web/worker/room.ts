import { DurableObject } from 'cloudflare:workers';
import { rtcIn } from 'engine/cursor';
import { diff } from 'engine/sync';
import type { Fixed } from './fields';
import { hereFor, seatIn, type Seat } from './here';
import { LIMITS, TableError } from './limits';
import { live, type LiveMessage, type LiveRule } from './live';
import { Pointers, type Rtc } from './pointers';
import type { ClientMessage, LogEntry, RoomView, Sent, ServerMessage } from './protocol';
import { say, type Words } from './say';
import { Table, type About, type NewEntry, type Result } from './table';
import type { Step, Thing } from './tree';

const LOG_ON_JOIN = 200;
/** How far back a message sent again is looked for: far more than a page holds unsent. */
const RESENT_WITHIN = 5000;
/** Stored for a change too big to keep both ways, so that Undo stops there and says so. */
const TOO_BIG = 'too big';

const bytes = (s: string) => new TextEncoder().encode(s).byteLength;

interface StepRow extends Record<string, SqlStorageValue> {
	id: number;
	line: string | null;
	step: string;
}

/** What a socket keeps through a sleep, unlike a map of sockets. */
interface Held {
	person: string;
	/** This page's name to the others' pages. No person's id has a ~. */
	who: string;
	seat: Seat;
	rtc?: Rtc;
}

/**
 * One room. It is billed while it runs, so it must be able to sleep: between messages it
 * holds no timer, no open fetch and nothing in memory that its storage lacks, and its
 * sockets are Cloudflare's to keep (`acceptWebSocket`, never `accept`). `sleep.test.ts`
 * fails when that breaks.
 */
export class GameRoom extends DurableObject<Env> {
	private table: Table | null;
	/** Bytes of each stored thing. */
	private sizes = new Map<string, number>();
	/** What each person here was last sent, to send only what differs. */
	private readonly views = new Map<string, RoomView>();
	private readonly pointers: Pointers;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// Answered without waking the room, so keeping a connection open costs nothing.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
		this.table = this.load();
		this.pointers = new Pointers({
			env,
			pages: () => this.sockets().map(([ws, { who, rtc }]) => ({ ws, who, rtc })),
			keep: (ws, rtc) => this.hold(ws, { rtc }),
			tell: (ws, m) => this.send(ws, { t: 'rtc', m }),
			wake: async (at) => {
				const set = await ctx.storage.getAlarm();
				if (set === null || set > at) await ctx.storage.setAlarm(at);
			}
		});
	}

	async alarm(): Promise<void> {
		await this.pointers.renew();
	}

	/** Null for an address nobody made a room at: reading it stores nothing. */
	private load(): Table | null {
		const { sql } = this.ctx.storage;
		if (!sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'about'").toArray().length) return null;
		const { json } = sql.exec<{ json: string }>('SELECT json FROM about').one();
		const rows = sql.exec<{ json: string }>('SELECT json FROM thing').toArray();
		const things = rows.map((r) => JSON.parse(r.json) as Thing);
		things.forEach((t, i) => this.sizes.set(t.id, bytes(rows[i].json)));
		return new Table(JSON.parse(json) as About, things);
	}

	/** Called once by the Worker when the room is made; the maker owns it. */
	async create(file: string, by: { id: string; name: string }): Promise<{ error?: Words }> {
		if (this.table) return { error: say('This room exists already.') };
		try {
			const table = Table.create(JSON.parse(file), by);
			this.ctx.storage.transactionSync(() => {
				const { sql } = this.ctx.storage;
				sql.exec('CREATE TABLE about (id INTEGER PRIMARY KEY, json TEXT NOT NULL)');
				// Without a rowid, a thing is one row written, not one more for an index.
				sql.exec('CREATE TABLE thing (id TEXT PRIMARY KEY, json TEXT NOT NULL) WITHOUT ROWID');
				sql.exec(
					'CREATE TABLE log (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, by TEXT, mid TEXT, line TEXT, step TEXT, undone INTEGER)'
				);
				this.store(
					table.tree.all().map((t) => [t.id, t]),
					table.about
				);
			});
			this.table = table;
			return {};
		} catch (e) {
			this.sizes.clear();
			// Not thrown on: an error crossing between objects loses its class and its wording.
			if (e instanceof TableError) return { error: e.said };
			if (e instanceof SyntaxError) return { error: say("This file isn't JSON.") };
			throw e;
		}
	}

	/** A socket for one person, named by the Worker in x-person and x-name. */
	async fetch(request: Request): Promise<Response> {
		const person = request.headers.get('x-person');
		if (!person) return new Response('no person', { status: 400 });
		const name = decodeURIComponent(request.headers.get('x-name') ?? person);
		const { table } = this;
		if (!table) return new Response('no such room', { status: 404 });
		const [client, server] = Object.values(new WebSocketPair());
		const newcomer = !this.online().includes(person);
		this.ctx.acceptWebSocket(server);
		this.look();
		const joined = table.join(person, name);
		const news = joined || table.changes().about;
		if (news) this.keep({ log: joined }, null, null);
		const who = `${person}~${crypto.randomUUID().slice(0, 8)}`;
		server.serializeAttachment({ person, who, seat: { open: [] } } satisfies Held);
		this.tellAll(joined, server);
		const view = this.viewFor(person);
		this.views.set(person, view);
		this.send(server, { t: 'full', view, log: this.recent(person), online: this.online() });
		if (newcomer) this.tellOnline(server);
		return new Response(null, { status: 101, webSocket: client });
	}

	private recent(person: string): LogEntry[] {
		const rows = this.ctx.storage.sql
			.exec<{ at: number; line: string }>(
				'SELECT at, line FROM log WHERE line IS NOT NULL ORDER BY id DESC LIMIT ?',
				LOG_ON_JOIN
			)
			.toArray()
			.reverse();
		return Table.linesFor(
			person,
			rows.map((r) => ({ ...(JSON.parse(r.line) as NewEntry), at: r.at }))
		);
	}

	async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
		const person = (ws.deserializeAttachment() as Held | null)?.person;
		const { table } = this;
		if (!person || !table || typeof data !== 'string') return;
		let sent: Sent;
		try {
			sent = JSON.parse(data);
			if ('live' in sent) return this.relay(ws, person, sent as unknown as LiveMessage);
			if ('seat' in sent) return this.sit(ws, seatIn(sent.seat));
			const rtc = rtcIn(sent);
			if (rtc) return this.pointers.take(ws, rtc);
			if (typeof sent.mid !== 'string' || sent.mid.length > 64) return;
		} catch {
			return;
		}
		const { mid, again, ...m } = sent;
		const answer = (error?: Words) => this.send(ws, { t: 'ack', mid, ...(error && { error }) });
		if (again && this.did(mid)) return answer();
		this.look();
		let result: Result;
		try {
			if (m.t === 'undo' || m.t === 'redo') result = this.takeBack(person, m.t === 'redo');
			else {
				result = table.handle(person, m as ClientMessage);
				this.keep(result, person, mid);
			}
		} catch (e) {
			// A change that failed halfway leaves nothing behind.
			table.rollback();
			if (!(e instanceof TableError)) console.error(e);
			return answer(e instanceof TableError ? e.said : say('Something went wrong.'));
		}
		this.tellAll(result.log);
		// After the change, so the page already knows the thing it is told to open.
		if (result.reply) this.send(ws, result.reply);
		answer();
		if (result.show)
			for (const [other, who] of this.sockets())
				if (other !== ws && table.sees(who.person, result.show, result.within))
					this.send(other, { t: 'show', id: result.show });
		if (result.save) await this.shelve(ws, person, result.save);
	}

	private relay(ws: WebSocket, person: string, m: LiveMessage): void {
		const table = this.table!;
		if (!Object.hasOwn(live, m.live)) return;
		const hears = (live[m.live] as LiveRule<LiveMessage>)(table, table.viewer(person), m);
		if (!hears) return;
		for (const [other, who] of this.sockets())
			if (other !== ws && hears(table.viewer(who.person)))
				this.send(other, { t: 'live', by: person, m });
	}

	/** Notes what this page shows, for the others who may know. */
	private sit(ws: WebSocket, seat: Seat | undefined): void {
		if (!seat) return;
		this.look();
		this.hold(ws, { seat });
		this.tellAll();
	}

	private hold(ws: WebSocket, part: Partial<Held>): void {
		const held = ws.deserializeAttachment() as Held | null;
		if (held) ws.serializeAttachment({ ...held, ...part });
	}

	/** Whether a message sent again was done the first time. */
	private did(mid: string): boolean {
		return !!this.ctx.storage.sql
			.exec(
				'SELECT 1 FROM log WHERE mid = ? AND id > (SELECT max(id) FROM log) - ? LIMIT 1',
				mid,
				RESENT_WITHIN
			)
			.toArray().length;
	}

	/** Stores what the table changed, with its log line and what takes it back in one row. */
	private keep({ log }: Result, person: string | null, mid: string | null): void {
		const { things, about, step } = this.table!.changes();
		const changed = step.done.length > 0;
		if (!changed && !log) return this.table!.settle();
		let kept = changed && person ? JSON.stringify(step satisfies Step) : null;
		if (kept && bytes(kept) > LIMITS.row) kept = TOO_BIG;
		this.ctx.storage.transactionSync(() => {
			this.store(things, about);
			this.ctx.storage.sql.exec(
				'INSERT INTO log (at, by, mid, line, step) VALUES (?, ?, ?, ?, ?)',
				Date.now(),
				person,
				mid,
				log ? JSON.stringify(log) : null,
				kept
			);
		});
		this.table!.settle();
	}

	private store(things: [string, Thing | undefined][], about?: Fixed<About>): void {
		const { sql } = this.ctx.storage;
		const rows = things.map(([id, t]) => ({ id, t, json: t && JSON.stringify(t) }));
		const sizes = new Map(this.sizes);
		for (const { id, t, json } of rows) {
			if (!json) sizes.delete(id);
			else if (sizes.set(id, bytes(json)).get(id)! > LIMITS.row)
				throw new TableError(say('{thing} is full: remove something from it.', { thing: t!.name }));
		}
		if ([...sizes.values()].reduce((a, b) => a + b, 0) > LIMITS.room)
			throw new TableError(say('This room is full: remove something first.'));
		for (const { id, json } of rows) {
			if (json) sql.exec('INSERT OR REPLACE INTO thing (id, json) VALUES (?, ?)', id, json);
			else sql.exec('DELETE FROM thing WHERE id = ?', id);
		}
		if (about)
			sql.exec('INSERT OR REPLACE INTO about (id, json) VALUES (1, ?)', JSON.stringify(about));
		this.sizes = sizes;
	}

	/** Undoes this person's last step, or with `again` redoes the last one they undid. */
	private takeBack(person: string, again: boolean): Result {
		const { sql } = this.ctx.storage;
		const [row] = sql
			.exec<StepRow>(
				again
					? // A new step after an undo leaves nothing to redo.
						`SELECT id, line, step FROM log WHERE by = ?1 AND undone = 1 AND step IS NOT NULL AND id >
						 coalesce((SELECT max(id) FROM log WHERE by = ?1 AND step IS NOT NULL AND undone IS NULL), 0)
						 ORDER BY id LIMIT 1`
					: `SELECT id, line, step FROM log WHERE by = ?1 AND step IS NOT NULL AND undone IS NULL
						 ORDER BY id DESC LIMIT 1`,
				person
			)
			.toArray();
		if (!row)
			throw new TableError(again ? say('Nothing to do again.') : say('Nothing to take back.'));
		if (row.step === TOO_BIG)
			throw new TableError(say('Your last change was too big to take back.'));
		// Marked even when refused below, or one step nobody can take back would block the rest.
		sql.exec('UPDATE log SET undone = ? WHERE id = ?', again ? null : 1, row.id);
		if (!this.table!.takeBack(person, JSON.parse(row.step) as Step, again))
			throw new TableError(say('Someone has changed that since, so it stays.'));
		const was = row.line && (JSON.parse(row.line) as NewEntry);
		const reworded = (w: Words) => {
			if (!w) return w;
			return again
				? say('does again: {what}', { what: w })
				: say('takes back: {what}', { what: w });
		};
		const log = was && {
			who: was.who,
			text: Object.fromEntries(Object.entries(was.text).map(([p, w]) => [p, reworded(w)]))
		};
		const result: Result = log ? { log } : {};
		// Stored with nobody's name, since it is the first step's undoing and no step itself.
		this.keep(result, null, null);
		return result;
	}

	private async shelve(ws: WebSocket, person: string, file: NonNullable<Result['save']>) {
		const { name } = file.room;
		try {
			if (bytes(JSON.stringify(file)) > LIMITS.row)
				throw new TableError(say('This table is too big to save as a system.'));
			const by = { id: person, name: this.table!.nameOf(person) };
			await this.env.SHELF.get(this.env.SHELF.idFromName('shelf')).put(by, file);
			this.send(ws, { t: 'saved', name });
		} catch (e) {
			const known = e instanceof TableError;
			if (!known) console.error(e);
			const message = known ? e.said : say('The table was not saved. Try again.');
			this.send(ws, { t: 'error', message });
		}
	}

	async webSocketClose(ws: WebSocket): Promise<void> {
		await this.leave(ws);
	}

	async webSocketError(ws: WebSocket): Promise<void> {
		await this.leave(ws);
	}

	private async leave(ws: WebSocket): Promise<void> {
		const held = ws.deserializeAttachment() as Held | null;
		this.look(ws);
		ws.serializeAttachment(null);
		try {
			ws.close();
		} catch {
			// Already closed by the other side.
		}
		if (!held || !this.table) return;
		this.tellAll();
		if (!this.online().includes(held.person)) {
			this.views.delete(held.person);
			this.tellOnline();
		}
		// Kept waiting for, so that what Realtime still holds of it is let go.
		await this.pointers.left({ ws, who: held.who, rtc: held.rtc });
	}

	/** Everyone here; `leaving` counts, though its socket is closed already. */
	private sockets(leaving?: WebSocket): [WebSocket, Held][] {
		return this.ctx.getWebSockets().flatMap((ws): [WebSocket, Held][] => {
			const held = ws.deserializeAttachment() as Held | null;
			const here = ws === leaving || ws.readyState === WebSocket.OPEN;
			return held && here ? [[ws, held]] : [];
		});
	}

	private online(): string[] {
		return [...new Set(this.sockets().map(([, { person }]) => person))];
	}

	private viewFor(person: string, leaving?: WebSocket): RoomView {
		const table = this.table!;
		const seats = this.sockets(leaving).map(([, h]): [string, Seat] => [h.person, h.seat]);
		return { ...table.view(person), ...hereFor(table, table.viewer(person), seats) };
	}

	/** Before a change: what everyone here sees now, which is what they were last sent. */
	private look(leaving?: WebSocket): void {
		if (!this.table) return;
		for (const person of this.online())
			if (!this.views.has(person)) this.views.set(person, this.viewFor(person, leaving));
	}

	/** Sends each person what changed for them: what they may not see never leaves the room. */
	private tellAll(log?: NewEntry, skip?: WebSocket): void {
		const at = Date.now();
		const messages = new Map<string, ServerMessage | null>();
		for (const person of this.online()) {
			const view = this.viewFor(person);
			const ops = diff(this.views.get(person), view);
			this.views.set(person, view);
			const lines = log ? Table.linesFor(person, [{ ...log, at }]) : [];
			// Silence, not an empty message: even that would tell of something hidden.
			messages.set(person, ops.length || lines.length ? { t: 'change', ops, log: lines } : null);
		}
		for (const [ws, { person }] of this.sockets()) {
			const m = messages.get(person);
			if (m && ws !== skip) this.send(ws, m);
		}
	}

	private tellOnline(skip?: WebSocket): void {
		const online = this.online();
		for (const [ws] of this.sockets()) if (ws !== skip) this.send(ws, { t: 'online', online });
	}

	private send(ws: WebSocket, m: ServerMessage): void {
		try {
			ws.send(JSON.stringify(m));
		} catch {
			// It is closing: its page comes back for the whole view.
		}
	}
}
