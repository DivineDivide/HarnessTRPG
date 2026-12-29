// One room, held open for Claude: what its person sees there, and the draft that Claude works on.
import { apply } from 'engine/sync';
import type {
	ClientMessage,
	FromClaude,
	LogEntry,
	RoomView,
	ServerMessage
} from '../../web/worker/protocol';
import { CAPS } from '../../web/worker/caps';
import { read, type Words } from '../../web/worker/say';
import { strike } from '../../web/worker/talk';

/** Refused, in words that Claude can act on. */
export class Refused extends Error {}

const ANSWER_MS = 15_000;
const LOG_KEPT = 50;
const LINK = /^(https?):\/\/([^/\s?#]+)\/r\/([a-z0-9]+)\/?(?:\?[^#\s]*)?#([0-9a-f]{64})$/;
/** Only a room on this computer may be reached without encryption, as the key would be readable. */
const HERE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

type Answer = Extract<ServerMessage, { mid: string }>;
type Unsent<T> = T extends unknown ? Omit<T, 'mid'> : never;
type Reply = ServerMessage | null;

interface Draft {
	id: string;
	list: ClientMessage[];
	/** What each change says, and the room as this person would see it with them all. */
	lines: Words[];
	view: RoomView;
}

const newDraft = (view: RoomView): Draft => ({
	id: crypto.randomUUID(),
	list: [],
	lines: [],
	view
});

/** Changes made by one call: all of them stay in the draft, or none. */
export interface Edit {
	/** The room with the draft as it is so far. */
	readonly view: RoomView;
	/** Adds these, and gives what the room replied to each. */
	send: (...list: ClientMessage[]) => Promise<Reply[]>;
	/** Asks what a message would reply, and keeps nothing of it. */
	peek: (m: ClientMessage) => Promise<Reply>;
}

export class Bridge {
	private room: { site: string; at: string; key: string } | null = null;
	private ws: WebSocket | null = null;
	private live: RoomView | null = null;
	/** Why the room won't have this key any more. */
	private over = '';
	private draft: Draft | null = null;
	/** The draft that landed last, which `undo` takes back. */
	private landed = '';
	private answers = new Map<string, (a: Answer | null) => void>();
	private log: LogEntry[] = [];
	/** What came of an earlier asking, told once. */
	private news: string[] = [];
	/** Calls go one after another: each builds on the draft the last one left. */
	private last: Promise<unknown> = Promise.resolve();

	/** Runs `act` once the calls before it are done. */
	inTurn<T>(act: () => Promise<T>): Promise<T> {
		const next = this.last.then(act, act);
		this.last = next.catch(() => {});
		return next;
	}

	get site(): string {
		return this.room?.site ?? '';
	}

	/** What Claude reads: the room, with the draft if there is one. */
	get view(): RoomView {
		if (!this.live) throw new Refused(NOT_JOINED);
		return this.draft?.list.length ? this.draft.view : this.live;
	}

	/** Who has the room open. */
	online: readonly string[] = [];

	/** The latest lines of the log. */
	get heard(): readonly LogEntry[] {
		return this.log;
	}

	get changes(): readonly Words[] {
		return this.draft?.lines ?? [];
	}

	/** What Claude should be told that it didn't ask for. */
	takeNews(): string[] {
		return this.news.splice(0);
	}

	async join(link: string): Promise<void> {
		const [, scheme, host, id, key] = LINK.exec(link.trim()) ?? [];
		// Nothing of what was given is said back: a link that is nearly right still holds a key.
		if (!key)
			throw new Refused(
				'That is no link to a room. It looks like https://…/r/ab12cd34#… and is made in the room, under "Your agent".'
			);
		if (scheme === 'http' && !HERE.test(host))
			throw new Refused('That link is not encrypted, so the key would be sent for anyone to read.');
		this.leave();
		const ws = scheme === 'http' ? 'ws' : 'wss';
		this.room = {
			site: `${scheme}://${host}`,
			at: `${ws}://${host}/api/rooms/${id}/ws`,
			key
		};
		await this.connect();
	}

	leave(): void {
		this.ws?.close();
		this.lost();
		this.room = this.live = this.draft = null;
		this.over = this.landed = '';
		this.news = [];
		this.log = [];
	}

	private lost(): void {
		if (this.ws) this.ws.onclose = this.ws.onmessage = null;
		this.ws = null;
		for (const answer of this.answers.values()) answer(null);
		this.answers.clear();
	}

	/** Makes sure that the room is there: a quiet socket may have been dropped since. */
	async connect(): Promise<void> {
		if (!this.room) throw new Refused(NOT_JOINED);
		if (this.over)
			throw new Refused(
				`${this.over} Ask the person for a new link: in the room's detail, under "Your agent".`
			);
		if (this.ws?.readyState === WebSocket.OPEN) return;
		this.lost();
		const { at, key, site } = this.room;
		// Node's own socket takes headers, which a browser's doesn't. The key is said nowhere else.
		const Socket = WebSocket as unknown as new (at: string, more: object) => WebSocket;
		const ws = new Socket(at, { headers: { Authorization: `Bearer ${key}` } });
		this.ws = ws;
		const first = await new Promise<ServerMessage | null>((done) => {
			const late = setTimeout(done, ANSWER_MS, null);
			ws.onerror = () => {};
			ws.onclose = () => (clearTimeout(late), done(null));
			ws.onmessage = (e) => (clearTimeout(late), done(JSON.parse(String(e.data))));
		});
		if (first?.t === 'error') {
			this.lost();
			throw new Refused(`${read(first.message)} Try again in a minute.`);
		}
		if (first?.t === 'over') {
			this.hear(first);
			return this.connect();
		}
		if (first?.t !== 'full') {
			this.lost();
			throw new Refused(`The room can't be reached at ${site}. Try again in a minute.`);
		}
		ws.onclose = () => this.ws === ws && this.lost();
		ws.onmessage = (e) => this.hear(JSON.parse(String(e.data)));
		this.hear(first);
	}

	private hear(m: ServerMessage): void {
		if (m.t === 'full') {
			this.settled(m.view);
			this.live = m.view;
			this.online = m.online;
			this.log = m.log.slice(-LOG_KEPT);
		} else if (m.t === 'change') {
			const next = structuredClone(this.live!);
			for (const op of m.ops) apply(next, op);
			this.settled(next);
			this.live = next;
			this.log = strike([...this.log, ...m.log].slice(-LOG_KEPT), m.struck);
		} else if (m.t === 'online') this.online = m.online;
		else if (m.t === 'over') {
			this.over = read(m.why);
			this.ws?.close();
			this.lost();
		} else if ('mid' in m) {
			// Read against the view it was worked out from, which the next message may change.
			if (m.t === 'tried' && this.draft) {
				this.draft.view = structuredClone(this.live!);
				for (const op of m.ops) apply(this.draft.view, op);
			}
			this.answers.get(m.mid)?.(m);
			this.answers.delete(m.mid);
		}
	}

	/** Notes what a GM made of what this Claude asked. */
	private settled(next: RoomView): void {
		const mine = (v: RoomView | null) => v?.asks.find((a) => a.who === v.me.id);
		const [was, now] = [mine(this.live), mine(next)];
		if (!was || was.came || (now && !now.came && now.id === was.id)) return;
		if (now?.id === was.id && now.came === 'applied') {
			this.landed = was.id;
			this.news.push('The GM applied what you asked for: it is in the room now.');
		} else if (now?.id === was.id)
			this.news.push('The GM turned down what you asked for: nothing changed.');
	}

	private async ask(m: Unsent<FromClaude>): Promise<Answer> {
		const sent = JSON.stringify({ ...m, mid: crypto.randomUUID() });
		// The room cuts off whoever sends more, without a word.
		if (sent.length > CAPS.message)
			throw new Refused(
				'That is more than the room takes at once. Apply what the draft holds first, or do it in parts, each applied before the next.'
			);
		// Once more on a new socket: the room does a draft once, however often it is sent.
		for (let again = false; ; again = true) {
			await this.connect();
			const answer = await new Promise<Answer | null>((done) => {
				const late = setTimeout(done, ANSWER_MS, null);
				const { mid } = JSON.parse(sent) as { mid: string };
				this.answers.set(mid, (a) => (clearTimeout(late), done(a)));
				this.ws!.send(sent);
			});
			if (answer) return answer;
			if (again) throw new Refused('The room did not answer. Try again in a minute.');
			this.ws?.close();
			this.lost();
		}
	}

	private async try(list: ClientMessage[]): Promise<{ lines: Words[]; replies: Reply[] }> {
		const draft = (this.draft ??= newDraft(this.live!));
		const a = await this.ask({ t: 'try', draft: draft.id, list });
		if (a.t === 'tried') return a;
		const at = a.t === 'ack' ? a.at : undefined;
		const why = (a.t === 'ack' && a.error && read(a.error)) || 'The room refused that.';
		throw Object.assign(new Refused(why), { at });
	}

	/** Works the draft out anew on the room as it is now. */
	async refresh(): Promise<void> {
		await this.connect();
		const { draft } = this;
		if (!draft?.list.length) return;
		try {
			const { lines } = await this.try(draft.list);
			draft.lines = lines;
		} catch (e) {
			const at = (e as { at?: number }).at;
			if (at === undefined) throw e;
			const what = draft.lines[at] ? ` (${read(draft.lines[at])})` : '';
			throw new Refused(
				`The room has changed, and change ${at + 1} of the draft${what} no longer fits: ${(e as Error).message} Drop it and what follows with discard, from: ${at + 1}, and make them anew.`
			);
		}
	}

	/** Adds to the draft what `act` sends, all or nothing, and gives a line for each change. */
	async edit(act: (e: Edit) => Promise<void>): Promise<Words[]> {
		await this.refresh();
		const draft = (this.draft ??= newDraft(this.live!));
		const was = { list: draft.list, lines: draft.lines, view: draft.view };
		if (!was.list.length) draft.view = this.live!;
		const send = async (...list: ClientMessage[]): Promise<Reply[]> => {
			if (!list.length) return [];
			const all = [...draft.list, ...list];
			const { lines, replies } = await this.try(all);
			Object.assign(draft, { list: all, lines });
			return replies.slice(-list.length);
		};
		const peek = async (m: ClientMessage) => {
			const { replies } = await this.try([...draft.list, m]);
			return replies.at(-1)!;
		};
		try {
			await act({
				get view() {
					return draft.view;
				},
				send,
				peek
			});
			return draft.lines.slice(was.list.length);
		} catch (e) {
			Object.assign(draft, was);
			throw e;
		}
	}

	/** Puts the draft in the room, or before a GM. True when it waits for one. */
	async apply(asked: string): Promise<boolean> {
		await this.connect();
		const { draft } = this;
		if (!draft?.list.length) throw new Refused('The draft is empty: make a change first.');
		const a = await this.ask({ t: 'land', draft: draft.id, list: draft.list, asked });
		if (a.t !== 'landed') throw new Refused(this.whyNot(a));
		this.draft = null;
		if (!a.waits) this.landed = draft.id;
		return a.waits;
	}

	private whyNot(a: Answer): string {
		return (a.t === 'ack' && a.error && read(a.error)) || 'The room refused that.';
	}

	/** Drops the draft, or its changes from the one with this number on. */
	discard(from = 1): number {
		const { draft } = this;
		const n = draft?.list.length ?? 0;
		if (!draft || from <= 1) this.draft = null;
		else {
			draft.list = draft.list.slice(0, from - 1);
			draft.lines = draft.lines.slice(0, from - 1);
		}
		return Math.max(0, n - Math.max(0, from - 1));
	}

	/** Takes back what waits for a GM, or else what landed last. */
	async undo(): Promise<string> {
		await this.connect();
		const waits = this.live!.asks.find((a) => a.who === this.live!.me.id && !a.came);
		if (!waits && !this.landed)
			throw new Refused('Nothing of yours has been applied since you joined.');
		const a = await this.ask(
			waits ? { t: 'withdraw', id: waits.id } : { t: 'undo', draft: this.landed }
		);
		if (a.t !== 'ack' || a.error) throw new Refused(this.whyNot(a));
		if (waits) return 'It no longer waits for the GM. Nothing changed.';
		this.landed = '';
		return 'Taken back, except what someone has changed since.';
	}
}

const NOT_JOINED =
	'Not in a room yet. Ask the person for their link and call join with it: they make it in the room\'s detail, under "Your agent".';
