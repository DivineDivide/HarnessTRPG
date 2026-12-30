import { DurableObject } from 'cloudflare:workers';
import { rtcIn } from 'engine/cursor';
import { diff, type Op } from 'engine/sync';
import { CAPS } from './caps';
import { BY_CLAUDE, Claudes, distinct, DraftError, landing, run } from './claude';
import { database } from './database';
import type { Fixed } from './fields';
import { hereFor, seatIn, type Seat } from './here';
import { hash, newKey } from './identity';
import { bytes, LIMITS, TableError } from './limits';
import { live, type LiveMessage, type LiveRule } from './live';
import { bury, keepCopy, take } from './lobby';
import { Pace } from './pace';
import { Pointers, type Rtc } from './pointers';
import type {
	AboutClaude,
	ClientMessage,
	FromClaude,
	LogEntry,
	RoomView,
	Sent,
	ServerMessage
} from './protocol';
import { say, type Words } from './say';
import { Table, type About, type Kept, type NewEntry, type Result, type Turn } from './table';
import { handOver } from './topics/people';
import { newId, type Step, type Thing } from './tree';

const LOG_ON_JOIN = 200;
/** How far back a message sent again is looked for: far more than a page holds unsent. */
const RESENT_WITHIN = 5000;
/** Letters of what a person asked their Claude for. */
const ASKED_MOST = 500;
/** Stored for a change too big to keep both ways, so that Undo stops there and says so. */
const TOO_BIG = 'too big';
const ENDS = 'ends';

interface StepRow extends Record<string, SqlStorageValue> {
	id: number;
	line: string | null;
	step: string;
}

/** Where the turns that brought a clock to a reading are noted, by the numbers of their log rows. */
const turnKey = ({ clock, to }: Turn) => `turn ${clock} ${to}`;
/** How often one turn may be played again after it was taken back, and each still be found. */
const TURNS_NOTED = 20;

/** What a socket keeps through a sleep, unlike a map of sockets. */
interface Held {
	person: string;
	/** This page's name to the others' pages. No person's id has a ~. */
	who: string;
	seat: Seat;
	rtc?: Rtc;
	/** No page but this person's Claude, who is never counted as here. */
	claude?: true;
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
	private readonly pace = new Pace();
	/** What the lobby hasn't been told yet, and whether it is being told now. */
	private news: { played: number | null } | null = null;
	private telling = false;
	private readonly pointers: Pointers;
	private readonly claudes: Claudes;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// Answered without waking the room, so keeping a connection open costs nothing.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
		this.claudes = new Claudes(ctx.storage.kv);
		this.table = this.load();
		this.pointers = new Pointers({
			env,
			pages: () => this.pages().map(([ws, { who, rtc }]) => ({ ws, who, rtc })),
			keep: (ws, rtc) => this.hold(ws, { rtc }),
			tell: (ws, m) => this.send(ws, { t: 'rtc', m }),
			wake: (at) => this.wake(at)
		});
	}

	/** A room has one alarm, set for whatever comes first. */
	private async wake(at: number): Promise<void> {
		const set = await this.ctx.storage.getAlarm();
		if (set === null || set > at) await this.ctx.storage.setAlarm(at);
	}

	/** When a room made to try the site goes. No other room has an end. */
	private get ends(): number | undefined {
		return this.ctx.storage.kv.get<number>(ENDS);
	}

	async alarm(): Promise<void> {
		const { ends } = this;
		if (this.table && (!ends || ends > Date.now())) {
			await this.pointers.renew();
			if (ends) await this.wake(ends);
			return;
		}
		// Emptied first: the day is over even when the lobby can't be told, and this runs again then.
		await this.empty(say('This room was here for a day, and the day is over.'));
		await bury(await database(this.env), this.ctx.id.name!);
	}

	/** Null for an address nobody made a room at: reading it stores nothing. */
	private load(): Table | null {
		const { sql } = this.ctx.storage;
		if (!sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'about'").toArray().length) return null;
		const { json } = sql.exec<{ json: string }>('SELECT json FROM about').one();
		const rows = sql.exec<{ json: string }>('SELECT json FROM thing').toArray();
		const things = rows.map((r) => JSON.parse(r.json) as Thing);
		things.forEach((t, i) => this.sizes.set(t.id, bytes(rows[i].json)));
		return this.withTurns(new Table(JSON.parse(json) as About, things));
	}

	private withTurns(table: Table): Table {
		table.turnTo = (turn) => this.turnTo(turn);
		return table;
	}

	/** What the last turn to this reading did, if it wasn't undone: its log row has all of it. */
	private turnTo(turn: Turn): Step | undefined {
		for (const id of (this.ctx.storage.kv.get<number[]>(turnKey(turn)) ?? []).reverse()) {
			const [row] = this.ctx.storage.sql
				.exec<{ step: string }>(
					'SELECT step FROM log WHERE id = ? AND step IS NOT NULL AND undone IS NULL',
					id
				)
				.toArray();
			if (row?.step === TOO_BIG) throw new TableError(say('That turn was too big to take back.'));
			if (row) return JSON.parse(row.step) as Step;
		}
		return undefined;
	}

	/** Called once by the Worker when the room is made; the maker owns it. `ends` is its last moment. */
	async create(
		file: string,
		by: { id: string; name: string },
		ends?: number
	): Promise<{ error?: Words }> {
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
			this.table = this.withTurns(table);
		} catch (e) {
			this.sizes.clear();
			// Not thrown on: an error crossing between objects loses its class and its wording.
			if (e instanceof TableError) return { error: e.said };
			if (e instanceof SyntaxError) return { error: say("This file isn't JSON.") };
			throw e;
		}
		if (ends) {
			this.ctx.storage.kv.put(ENDS, ends);
			await this.wake(ends);
		}
		await this.report();
		return {};
	}

	/** Deletes the room for good. */
	async remove(by: string, admin: boolean): Promise<{ error?: Words }> {
		const { table } = this;
		if (!table) return { error: say('There is no such room.') };
		const owns = by === table.about.owner;
		if (!owns && !admin) return { error: say('Only the room’s owner can do that.') };
		await bury(await database(this.env), this.ctx.id.name!, by);
		const who = table.nameOf(by);
		await this.empty(
			owns ? say('{who} deleted this room.', { who }) : say('This room was deleted.')
		);
		return {};
	}

	private async empty(why: Words): Promise<void> {
		this.table = null;
		this.views.clear();
		this.sizes.clear();
		this.claudes.clear();
		const were = this.sockets();
		for (const [ws] of were) {
			this.send(ws, { t: 'over', why });
			this.shut(ws, 4404);
		}
		await this.ctx.storage.deleteAll();
		const pages = were.filter(([, { claude }]) => !claude);
		await Promise.all(pages.map(([ws, { who, rtc }]) => this.pointers.left({ ws, who, rtc })));
	}

	/** Names the room for someone in the lobby, under the rules that hold inside it. */
	async rename(by: string, name: unknown): Promise<{ error?: Words }> {
		return this.asked((table) => {
			const m = { t: 'rename', id: table.about.root, name } as ClientMessage;
			return { result: table.handle(by, m), by };
		});
	}

	/** Gives the room to someone in it, who may own `most` at once. Nobody can undo it alone. */
	async handOver(by: string, to: string, most: number): Promise<{ error?: Words }> {
		const about = this.table?.about;
		const p = about?.people.find((x) => x.id === to);
		if (by !== about?.owner) return { error: say('Only the room’s owner can do that.') };
		if (!p || to === by) return { error: say('That names someone who is not here.') };
		if (!(await take(await database(this.env), this.ctx.id.name!, to, most)))
			return { error: say('{who} has {n} rooms already.', { who: p.name, n: most }) };
		return this.asked((table) => ({ result: { log: handOver(table, table.viewer(by), to) } }));
	}

	/** Does what someone asked from outside the room, and tells everyone in it. */
	private asked(act: (table: Table) => { result: Result; by?: string }): { error?: Words } {
		const { table } = this;
		if (!table) return { error: say('There is no such room.') };
		this.look();
		try {
			const { result, by } = act(table);
			this.keep(result, by ?? null, null);
			this.tellAll(result.log);
			return {};
		} catch (e) {
			table.rollback();
			if (e instanceof TableError) return { error: e.said };
			throw e;
		}
	}

	/**
	 * Tells the lobby what it shows of the room: when it is made, when someone comes or leaves, and
	 * when its name or people change. One at a time, so an older word never lands on a newer one.
	 */
	private async report(played: number | null = null): Promise<void> {
		this.news = { played: played ?? this.news?.played ?? null };
		if (this.telling) return;
		this.telling = true;
		try {
			const db = await database(this.env);
			while (this.news && this.table) {
				const { about, tree } = this.table;
				const here = this.online();
				const { played } = this.news;
				this.news = null;
				await keepCopy(db, {
					id: this.ctx.id.name!,
					name: tree.get(about.root).name,
					owner: about.owner,
					played,
					people: about.people.map(({ id, name, gm }) => ({
						id,
						name,
						gm: !!gm,
						here: here.includes(id)
					}))
				});
			}
		} catch (e) {
			// The next word holds all of it again, and the game goes on without a lobby.
			console.error(e);
		} finally {
			this.telling = false;
		}
	}

	/** Someone no longer keeps this room in their list, so their Claude has no more to do here. */
	async leaves(person: string): Promise<void> {
		if (!this.table || person === this.table.about.owner || !this.claudes.has(person)) return;
		this.look();
		this.letIn(person, null);
		this.tellAll();
	}

	/** A socket for one person, named by the Worker in x-person and x-name, or for whose x-key it is. */
	async fetch(request: Request): Promise<Response> {
		const { table } = this;
		if (!table) return new Response('no such room', { status: 404 });
		const key = request.headers.get('x-key');
		if (key) return this.fetchClaude(key);
		const person = request.headers.get('x-person');
		if (!person) return new Response('no person', { status: 400 });
		const name = decodeURIComponent(request.headers.get('x-name') ?? person);
		if (request.headers.get('x-guest') === 'yes' && !this.ends)
			return new Response('sign in', { status: 401 });
		if (this.isFull(person)) return new Response('full', { status: 429 });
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
		if (newcomer) {
			this.tellOnline(server);
			void this.report(Date.now());
		}
		return new Response(null, { status: 101, webSocket: client });
	}

	/** A person's Claude hears what that person's pages hear, and nobody is told that it came. */
	private fetchClaude(key: string): Response {
		const person = this.claudes.whose(key);
		if (!person) return new Response('no such key', { status: 401 });
		if (this.isFull(person)) return new Response('full', { status: 429 });
		const [client, server] = Object.values(new WebSocketPair());
		this.ctx.acceptWebSocket(server);
		const held: Held = { person, who: '', seat: { open: [] }, claude: true };
		server.serializeAttachment(held);
		this.look();
		const view = this.views.get(person)!;
		this.send(server, { t: 'full', view, log: this.recent(person), online: this.online() });
		return new Response(null, { status: 101, webSocket: client });
	}

	/** Lets a person's Claude in by the key with this hash, or not at all. The old key ends at once. */
	private letIn(person: string, hash: string | null): void {
		this.claudes.let(person, hash);
		const why = say('This key opens no room any more. Make a new one in the room.');
		for (const [ws, held] of this.sockets()) {
			if (!held.claude || held.person !== person) continue;
			this.send(ws, { t: 'over', why });
			this.shut(ws, 4401);
		}
		// Nobody is sent it any more, so it would be old when they come back.
		if (!this.hearers().includes(person)) this.views.delete(person);
	}

	private isFull(person: string): boolean {
		const open = this.sockets();
		const { people } = this.table!.about;
		return (
			open.length >= CAPS.sockets ||
			open.filter(([, held]) => held.person === person).length >= CAPS.socketsEach ||
			(people.length >= CAPS.people && !people.some((p) => p.id === person))
		);
	}

	private recent(person: string): LogEntry[] {
		const rows = this.ctx.storage.sql
			.exec<{ at: number; line: string; undone: number | null }>(
				'SELECT at, line, undone FROM log WHERE line IS NOT NULL ORDER BY id DESC LIMIT ?',
				LOG_ON_JOIN
			)
			.toArray()
			.reverse();
		return this.table!.linesFor(
			person,
			rows.map(({ at, line, undone }) => ({
				...(JSON.parse(line) as NewEntry),
				at,
				undone: !!undone
			}))
		);
	}

	async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
		if (!this.pace.allows(ws, data)) return this.leave(ws, 4429);
		const held = ws.deserializeAttachment() as Held | null;
		const { table } = this;
		if (!held || !table || typeof data !== 'string') return;
		if (held.claude) return this.hearClaude(ws, held.person, data);
		const { person } = held;
		let sent: Sent;
		try {
			sent = JSON.parse(data);
			if ('live' in sent) return this.relay(ws, person, sent as unknown as LiveMessage);
			if ('seat' in sent) return this.sit(ws, seatIn(sent.seat));
			const rtc = rtcIn(sent);
			if (rtc) return this.pointers.take(ws, rtc);
			if (typeof sent.mid !== 'string' || sent.mid.length > 64) return;
			if (sent.mid.startsWith(BY_CLAUDE)) return;
		} catch {
			return;
		}
		const { mid, again, ...m } = sent;
		const answer = (error?: Words) => this.send(ws, { t: 'ack', mid, ...(error && { error }) });
		if (again && this.did(mid)) return answer();
		// Made before the change begins: another message could come in while this one waits.
		const key = m.t === 'claude' && m.on ? newKey() : null;
		const hashed = key && (await hash(key));
		if (this.table !== table) return;
		this.look();
		let result: Result;
		try {
			if (m.t === 'undo' || m.t === 'redo') result = this.takeBack(person, m.t === 'redo');
			else if (m.t === 'claude' || m.t === 'settle' || m.t === 'withdraw') {
				result = this.aboutClaude(person, m, hashed);
				if (key) result.reply = { t: 'key', key };
			} else {
				result = table.handle(person, m as ClientMessage);
				this.keep(result, person, mid);
			}
		} catch (e) {
			// A change that failed halfway leaves nothing behind.
			table.rollback();
			if (!(e instanceof TableError)) console.error(e);
			return answer(e instanceof TableError ? e.said : say('Something went wrong.'));
		}
		this.tellAll(result.log, undefined, result.struck);
		// After the change, so the page already knows the thing it is told to open.
		if (result.reply) this.send(ws, result.reply);
		answer();
		if (result.show)
			for (const [other, who] of this.pages())
				if (other !== ws && table.sees(who.person, result.show, result.within))
					this.send(other, { t: 'show', id: result.show });
		if (result.save) await this.shelve(ws, person, result.save);
	}

	private aboutClaude(person: string, m: AboutClaude, key: string | null): Result {
		const { claudes } = this;
		if (m.t === 'claude') this.letIn(person, key);
		else if (m.t === 'withdraw') claudes.drop(person, m.id);
		else {
			const table = this.table!;
			table.gmOnly(table.viewer(person));
			const { person: maker, draft } = claudes.find(m.id);
			if (!m.apply) claudes.settle(maker, 'refused');
			// Its maker's own rights, as they are now. The step is this GM's, who can undo what they agreed to.
			else return this.land(maker, draft, person, () => claudes.settle(maker, 'applied'));
		}
		return {};
	}

	/** Does a whole draft of `person`'s as one step of `by`'s. */
	private land(
		person: string,
		{ draft, list }: { draft: string; list: ClientMessage[] },
		by: string,
		landed = () => {}
	): Result {
		const { result } = run(this.table!, person, this.claudes.seed(person, draft), list);
		this.keep(result, by, landing(person, draft));
		landed();
		return result;
	}

	private hearClaude(ws: WebSocket, person: string, data: string): void {
		let m: FromClaude;
		try {
			m = JSON.parse(data);
			if (typeof m.mid !== 'string' || m.mid.length > 64) return;
		} catch {
			return;
		}
		const { mid } = m;
		const { claudes } = this;
		const table = this.table!;
		this.look();
		try {
			// Every change of a draft is worked out anew each time it is tried.
			const list = 'list' in m && Array.isArray(m.list) ? m.list.length : 0;
			if (!this.pace.allows(ws, '', Date.now(), list / CAPS.perSecond))
				return void this.leave(ws, 4429);
			if (m.t === 'try') {
				const twin = table.twin();
				const { lines, replies } = run(twin, person, claudes.seed(person, m.draft), m.list);
				twin.settle();
				const now = this.views.get(person)!;
				const ops = diff(now, { ...now, ...twin.view(person) });
				return this.send(ws, { t: 'tried', mid, ops, lines: lines(person), replies });
			}
			let result: Result = {};
			let waits = false;
			if (m.t === 'land') {
				const { draft, list } = m;
				const seed = claudes.seed(person, draft);
				waits = !table.viewer(person).gm;
				// Sent again after a lost answer, it is neither done twice nor asked twice.
				if (this.did(landing(person, draft))) waits = false;
				else if (claudes.asked(person, draft)) waits = true;
				else if (!waits) result = this.land(person, { draft, list }, person);
				else {
					const { lines } = run(table.twin(), person, seed, list);
					const gm = table.about.owner;
					const asked = String(m.asked ?? '').trim();
					const words = {
						asked: asked.slice(0, ASKED_MOST),
						gm: distinct(lines(gm)),
						own: distinct(lines(person))
					};
					if (!words.gm.length) throw new TableError(say('That changes nothing.'));
					claudes.ask(person, { id: draft, ...words }, { draft, list });
				}
			} else if (m.t === 'withdraw') claudes.drop(person, m.id);
			else if (m.t === 'undo') {
				claudes.seed(person, m.draft);
				result = this.takeBack(person, false, landing(person, m.draft));
			} else throw new TableError(say("A draft can't hold that."));
			this.tellAll(result.log, undefined, result.struck);
			this.send(ws, m.t === 'land' ? { t: 'landed', mid, waits } : { t: 'ack', mid });
		} catch (e) {
			table.rollback();
			if (!(e instanceof TableError)) console.error(e);
			const error = e instanceof TableError ? e.said : say('Something went wrong.');
			this.send(ws, { t: 'ack', mid, error, ...(e instanceof DraftError && { at: e.at }) });
		}
	}

	private relay(ws: WebSocket, person: string, m: LiveMessage): void {
		const table = this.table!;
		if (!Object.hasOwn(live, m.live)) return;
		const hears = (live[m.live] as LiveRule<LiveMessage>)(table, table.viewer(person), m);
		if (!hears) return;
		for (const [other, who] of this.pages())
			if (other !== ws && hears(table.viewer(who.person)))
				this.send(other, { t: 'live', by: person, m });
	}

	/** Notes what this page shows, for the others who may know. */
	private sit(ws: WebSocket, seat: Seat | undefined): void {
		if (!seat) return;
		this.look();
		this.hold(ws, { seat });
		// Nothing in the room is new, and a view of all of it takes as long as a change does.
		const moved = (p: string) => ({ ...this.views.get(p)!, ...this.seated(p) });
		this.tellAll(undefined, undefined, undefined, moved);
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
	private keep(result: Result, person: string | null, mid: string | null): void {
		const { log, pressed, unseen, turn } = result;
		const { things, about, step } = this.table!.changes();
		const changed = step.done.length > 0;
		if (!changed && !log) return this.table!.settle();
		if (log) log.id = newId();
		const all: Kept = { ...step, ...(pressed && { pressed }) };
		let kept = changed && person ? JSON.stringify(all) : null;
		if (kept && bytes(kept) > LIMITS.row) kept = TOO_BIG;
		this.ctx.storage.transactionSync(() => {
			this.store(things, about);
			const { id } = this.ctx.storage.sql
				.exec<{ id: number }>(
					'INSERT INTO log (at, by, mid, line, step) VALUES (?, ?, ?, ?, ?) RETURNING id',
					Date.now(),
					unseen ? null : person,
					mid,
					log ? JSON.stringify(log) : null,
					kept
				)
				.one();
			if (!turn) return;
			const { kv } = this.ctx.storage;
			const noted = kv.get<number[]>(turnKey(turn)) ?? [];
			kv.put(turnKey(turn), [...noted, id].slice(-TURNS_NOTED));
		});
		this.table!.settle();
		const { root } = this.table!.about;
		const listed = ({ p }: Op) =>
			p[0] === 'about' ? p[1] === 'people' || p[1] === 'owner' : p[1] === root && p[2] === 'name';
		if (step.done.some(listed)) void this.report();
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

	/**
	 * Strikes the line of this person's last step and undoes it, or with `again` redoes the last one they undid. With `landed`
	 * it is a draft of theirs, whoever agreed to it: its message id says whose it was.
	 */
	private takeBack(person: string, again: boolean, landed?: string): Result {
		const { sql } = this.ctx.storage;
		const [row] = sql
			.exec<StepRow>(
				landed
					? `SELECT id, line, step FROM log WHERE mid = ?1 AND step IS NOT NULL AND undone IS NULL
						 AND id > (SELECT max(id) FROM log) - ${RESENT_WITHIN} ORDER BY id DESC LIMIT 1`
					: again
						? // A new step after an undo leaves nothing to redo.
							`SELECT id, line, step FROM log WHERE by = ?1 AND undone = 1 AND step IS NOT NULL AND id >
						 coalesce((SELECT max(id) FROM log WHERE by = ?1 AND step IS NOT NULL AND undone IS NULL), 0)
						 ORDER BY id LIMIT 1`
						: `SELECT id, line, step FROM log WHERE by = ?1 AND step IS NOT NULL AND undone IS NULL
						 ORDER BY id DESC LIMIT 1`,
				landed ?? person
			)
			.toArray();
		if (!row)
			throw new TableError(again ? say('Nothing to do again.') : say('Nothing to take back.'));
		if (row.step === TOO_BIG)
			throw new TableError(say('Your last change was too big to take back.'));
		const mark = (undone: number | null) =>
			sql.exec('UPDATE log SET undone = ? WHERE id = ?', undone, row.id);
		// One that nobody can take back would block the rest: passed over from now on, it stays as it
		// is, standing (0) or struck (2).
		mark(again ? 2 : 0);
		if (!this.table!.takeBack(person, JSON.parse(row.step) as Kept, again))
			throw new TableError(say('Someone has changed that since, so it stays.'));
		const log = row.line && (JSON.parse(row.line) as NewEntry);
		// Stored with nobody's name, since it is the first step's undoing and no step itself.
		this.keep({}, null, null);
		mark(again ? null : 1);
		return log ? { struck: { log, undone: !again } } : {};
	}

	private async shelve(ws: WebSocket, person: string, file: NonNullable<Result['save']>) {
		const { name } = file.room;
		try {
			if (bytes(JSON.stringify(file)) > LIMITS.row)
				throw new TableError(say('This table is too big to save as a system.'));
			if (this.ends)
				throw new TableError(say('Sign in to save a system. Until then, export its file.'));
			const by = { id: person, name: this.table!.nameOf(person) };
			const full = await this.env.SHELF.get(this.env.SHELF.idFromName('shelf')).put(by, file);
			if (full) throw new TableError(full);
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

	private async leave(ws: WebSocket, code?: number): Promise<void> {
		const held = ws.deserializeAttachment() as Held | null;
		this.look(ws);
		this.shut(ws, code);
		if (!held || !this.table) return;
		this.tellAll();
		if (!this.hearers().includes(held.person)) this.views.delete(held.person);
		if (held.claude) return;
		if (!this.online().includes(held.person)) {
			this.tellOnline();
			void this.report(Date.now());
		}
		// Kept waiting for, so that what Realtime still holds of it is let go.
		await this.pointers.left({ ws, who: held.who, rtc: held.rtc });
	}

	/** Nothing more is heard from it or sent to it. */
	private shut(ws: WebSocket, code?: number): void {
		ws.serializeAttachment(null);
		try {
			ws.close(code);
		} catch {
			// Already closed by the other side.
		}
	}

	/** Everyone here; `leaving` counts, though its socket is closed already. */
	private sockets(leaving?: WebSocket): [WebSocket, Held][] {
		return this.ctx.getWebSockets().flatMap((ws): [WebSocket, Held][] => {
			const held = ws.deserializeAttachment() as Held | null;
			const here = ws === leaving || ws.readyState === WebSocket.OPEN;
			return held && here ? [[ws, held]] : [];
		});
	}

	private pages(leaving?: WebSocket): [WebSocket, Held][] {
		return this.sockets(leaving).filter(([, { claude }]) => !claude);
	}

	private online(): string[] {
		return [...new Set(this.pages().map(([, { person }]) => person))];
	}

	/** Everyone who is sent what changes: those here, and whoever's Claude is. */
	private hearers(): string[] {
		return [...new Set(this.sockets().map(([, { person }]) => person))];
	}

	private seated(person: string, leaving?: WebSocket): ReturnType<typeof hereFor> {
		const seats = this.pages(leaving).map(([, h]): [string, Seat] => [h.person, h.seat]);
		return hereFor(this.table!, this.table!.viewer(person), seats);
	}

	private viewFor(person: string, leaving?: WebSocket): RoomView {
		const table = this.table!;
		const { claudes } = this;
		return {
			...table.view(person),
			...this.seated(person, leaving),
			asks: claudes.shown(table.viewer(person)),
			...(claudes.has(person) && { claude: true })
		};
	}

	/** Before a change: what everyone here sees now, which is what they were last sent. */
	private look(leaving?: WebSocket): void {
		if (!this.table) return;
		for (const person of this.hearers())
			if (!this.views.has(person)) this.views.set(person, this.viewFor(person, leaving));
	}

	/** Sends each person what changed for them: what they may not see never leaves the room. */
	private tellAll(
		log?: NewEntry,
		skip?: WebSocket,
		struck?: Result['struck'],
		viewOf = (person: string) => this.viewFor(person)
	): void {
		const at = Date.now();
		const messages = new Map<string, ServerMessage | null>();
		for (const person of this.hearers()) {
			const view = viewOf(person);
			const ops = diff(this.views.get(person), view);
			this.views.set(person, view);
			const read = (e?: NewEntry) => (e ? this.table!.linesFor(person, [{ ...e, at }]) : []);
			const lines = read(log);
			const [old] = read(struck?.log);
			const strike = old?.id && { struck: { id: old.id, undone: struck!.undone } };
			// Silence, not an empty message: even that would tell of something hidden.
			const news = ops.length || lines.length || strike;
			messages.set(person, news ? { t: 'change', ops, log: lines, ...strike } : null);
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
