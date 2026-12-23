import { DurableObject } from 'cloudflare:workers';
import type { ClientMessage, ServerMessage } from './protocol';
import { Table, type NewEntry, type Result, type TableSave } from './table';
import { TableError } from './tree';

const LOG_ON_JOIN = 200;
/** A row of a Durable Object's SQLite holds 2 MB; the rest is headroom. */
const MAX_SAVE = 1_900_000;

type Row = NewEntry & { id: number; at: number };

/** One room: its table in memory, a snapshot after every change, the log as rows, and the open sockets. */
export class GameRoom extends DurableObject<Env> {
	private table: Table | null = null;
	private readonly sockets = new Map<WebSocket, string>();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		const sql = ctx.storage.sql;
		sql.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY, json TEXT NOT NULL)');
		sql.exec(
			'CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, json TEXT)'
		);
		this.table = this.load();
	}

	private load(): Table | null {
		const [row] = this.ctx.storage.sql
			.exec<{ json: string }>('SELECT json FROM snapshot WHERE id = 1')
			.toArray();
		return row ? new Table(JSON.parse(row.json) as TableSave) : null;
	}

	/** Called once by the Worker when the room is made; the maker is its GM. */
	async create(file: string, gm: string): Promise<{ error?: string }> {
		if (this.table) return { error: 'This room exists already.' };
		try {
			this.table = Table.create(JSON.parse(file), gm);
			this.persist();
			return {};
		} catch (e) {
			this.table = null;
			// Not thrown on: an error crossing between objects loses its class and its wording.
			if (e instanceof TableError) return { error: e.message };
			if (e instanceof SyntaxError) return { error: "This file isn't JSON." };
			throw e;
		}
	}

	/** A socket for one person, named by the Worker in x-person. */
	async fetch(request: Request): Promise<Response> {
		const person = request.headers.get('x-person');
		if (!person) return new Response('no person', { status: 400 });
		const [client, server] = Object.values(new WebSocketPair());
		server.accept();
		if (!this.table) {
			this.send(server, { t: 'error', message: 'There is no such room.' });
			server.close(4404, 'There is no such room.');
			return new Response(null, { status: 101, webSocket: client });
		}
		const joined = this.append(this.table.join(person));
		if (joined.length) this.persist();
		this.sockets.set(server, person);
		server.addEventListener('message', (e) => this.receive(server, e.data));
		server.addEventListener('close', () => this.leave(server));
		server.addEventListener('error', () => this.leave(server));
		const rows = this.ctx.storage.sql
			.exec<{ id: number; at: number; json: string }>(
				'SELECT id, at, json FROM log ORDER BY id DESC LIMIT ?',
				LOG_ON_JOIN
			)
			.toArray()
			.reverse();
		this.send(server, {
			t: 'state',
			view: this.table.view(person, this.online()),
			log: Table.linesFor(
				person,
				rows.map((r) => ({ ...(JSON.parse(r.json) as NewEntry), id: r.id, at: r.at }))
			),
			full: true
		});
		this.broadcast(joined, server);
		return new Response(null, { status: 101, webSocket: client });
	}

	private receive(ws: WebSocket, data: string | ArrayBuffer): void {
		const person = this.sockets.get(ws);
		if (!person || !this.table || typeof data !== 'string') return;
		let r: Result;
		try {
			r = this.table.handle(person, JSON.parse(data) as ClientMessage);
			if (r.log) this.persist();
		} catch (e) {
			// Back to the last save, so a change that failed halfway leaves nothing behind.
			this.table = this.load();
			if (!(e instanceof TableError)) console.error(e);
			const message = e instanceof TableError ? e.message : 'Something went wrong.';
			return this.send(ws, { t: 'error', message });
		}
		if (r.save) void this.keep(ws, person, r.save.room.name, JSON.stringify(r.save));
		if (r.log) this.broadcast(this.append(r.log));
		// After the state, so the page already knows the thing it is told to open.
		if (r.reply) this.send(ws, r.reply);
		if (r.show)
			for (const [other, who] of this.sockets)
				if (other !== ws && this.table.sees(who, r.show))
					this.send(other, { t: 'show', id: r.show });
	}

	private async keep(ws: WebSocket, by: string, name: string, json: string): Promise<void> {
		try {
			await this.env.SHELF.get(this.env.SHELF.idFromName('shelf')).put(name, by, json);
			this.send(ws, { t: 'saved', name });
		} catch (e) {
			console.error(e);
			this.send(ws, { t: 'error', message: 'The table was not saved. Try again.' });
		}
	}

	private leave(ws: WebSocket): void {
		if (!this.sockets.delete(ws)) return;
		try {
			ws.close();
		} catch {
			// Already closed by the other side.
		}
		this.broadcast([]);
	}

	private online(): string[] {
		return [...new Set(this.sockets.values())];
	}

	private persist(): void {
		const json = JSON.stringify(this.table!.saved());
		if (new TextEncoder().encode(json).byteLength > MAX_SAVE)
			throw new TableError('This room is full: remove something first.');
		this.ctx.storage.sql.exec('INSERT OR REPLACE INTO snapshot (id, json) VALUES (1, ?)', json);
	}

	private append(entries: NewEntry[]): Row[] {
		return entries.map((e) => {
			const at = Date.now();
			const { id } = this.ctx.storage.sql
				.exec<{ id: number }>(
					'INSERT INTO log (at, json) VALUES (?, ?) RETURNING id',
					at,
					JSON.stringify(e)
				)
				.one();
			return { ...e, id, at };
		});
	}

	/** Every socket gets its own view: what one person may not see never leaves the room. */
	private broadcast(log: Row[], skip: WebSocket | null = null): void {
		const online = this.online();
		for (const [ws, person] of this.sockets) {
			if (ws === skip) continue;
			this.send(ws, {
				t: 'state',
				view: this.table!.view(person, online),
				log: Table.linesFor(person, log),
				full: false
			});
		}
	}

	private send(ws: WebSocket, m: ServerMessage): void {
		try {
			ws.send(JSON.stringify(m));
		} catch {
			this.sockets.delete(ws);
		}
	}
}
