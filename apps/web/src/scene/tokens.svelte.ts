import { keepOn } from 'engine/board';
import type { LiveMessage } from '../../worker/live';
import type { ServerMessage, ViewThing } from '../../worker/protocol';
import { mapSize, spanOf } from '../../worker/tree';
import type { Game } from '../game.svelte';

/** Squares from a map's left and top, the first being 0. */
export interface Spot {
	x: number;
	y: number;
}

/** How many squares across a thing stands on a map of this size. */
export const squaresOf = (t: ViewThing, map: { columns: number; rows: number }): number =>
	Math.min(t.size ?? spanOf(t), map.columns, map.rows);

/** Each one wakes the room, so at most ten a second. */
const SEND_MS = 100;
/** Someone cut off says nothing, and neither does someone who holds still: by then it goes back. */
const SILENT_MS = 10_000;
/** As long as SceneMap takes to glide it. */
const GLIDE_MS = 250;

interface Held extends Spot {
	by: string;
	/** Where it stood when it was taken: once it stands elsewhere, the drag is over. */
	from: string;
	back?: true;
}

const placeOf = (t: ViewThing) => `${t.parent} ${t.x} ${t.y}`;

/** Tokens on their way: those others drag, and the one this person has just put somewhere. */
export class Tokens {
	private held = $state.raw<Record<string, Held>>({});
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** Shown where it was put until the room answers. Its key still down, it is not sent yet. */
	private mine = $state.raw<(Spot & { id: string; on: string; walking?: true }) | null>(null);
	/** A token to keep the keyboard on, once it is on the map. */
	follow = '';
	private next: (Spot & { id: string }) | null = null;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private sentAt = -SEND_MS;
	private shown = false;

	constructor(private readonly game: Game) {}

	/** Where to draw it, and whose hand it is in; undefined is off the map. */
	at(t: ViewThing): (Spot & { by?: string; back?: true }) | undefined {
		const h = this.held[t.id];
		if (h && h.from === placeOf(t) && !h.back) return h;
		const { x, y } = this.mine?.id === t.id && this.mine.on === t.parent ? this.mine : t;
		return x === undefined || y === undefined
			? undefined
			: { x, y, ...(h?.back && { back: true }) };
	}

	/** Stands it on a square, if that is news. */
	put(t: ViewThing, { x, y }: Spot): void {
		if (!this.game.conn.unsent && t.x === x && t.y === y) {
			this.mine = null;
			return;
		}
		this.mine = { id: t.id, on: t.parent!, x, y };
		this.game.send({ t: 'move', id: t.id, to: t.parent!, x, y });
	}

	/** One square further, shown here at once. */
	step(t: ViewThing, dx: number, dy: number): void {
		const scene = this.game.things.get(t.parent!);
		const at = this.at(t);
		if (!scene || !at) return;
		const map = mapSize(scene);
		const size = squaresOf(t, map);
		const to = (n: number, by: number, count: number) =>
			keepOn(Math.round(keepOn(n, size, count)) + by, size, count);
		const [x, y] = [to(at.x, dx, map.columns), to(at.y, dy, map.rows)];
		this.mine = { id: t.id, on: scene.id, x, y, walking: true };
	}

	/** The key is up: however far it went, it is one move. */
	stand(t: ViewThing): void {
		if (this.mine?.walking && this.mine.id === t.id) this.put(t, this.mine);
	}

	/** Shows the others where this person's drag is. */
	drag(t: ViewThing, { x, y }: Spot): void {
		if (!t.take || !this.game.together.others.length) return;
		const round = (n: number) => Math.round(n * 100) / 100;
		this.next = { id: t.id, x: round(x), y: round(y) };
		this.timer ??= setTimeout(
			() => {
				this.timer = undefined;
				this.sentAt = performance.now();
				this.shown = true;
				this.game.conn.live({ live: 'drag', ...this.next! });
			},
			Math.max(0, this.sentAt + SEND_MS - performance.now())
		);
	}

	/** This person's drag is over. */
	release(): void {
		clearTimeout(this.timer);
		this.timer = undefined;
		if (this.shown) this.game.conn.live({ live: 'drag', id: this.next!.id });
		this.shown = false;
		this.next = null;
	}

	hears(m: ServerMessage): void {
		if (m.t === 'live' && m.m.live === 'drag') this.moved(m.by, m.m);
		else if (m.t === 'online') {
			for (const [id, { by }] of Object.entries(this.held))
				if (!m.online.includes(by)) this.back(id);
		} else if (m.t === 'full') this.stop();
		else if (m.t === 'ack' && !this.game.conn.unsent) {
			this.follow = '';
			if (!this.mine?.walking) this.mine = null;
		}
	}

	private moved(by: string, { id, x, y }: LiveMessage & { live: 'drag' }): void {
		const t = this.game.things.get(id);
		if (!t) return;
		if (x === undefined || y === undefined) {
			if (this.held[id]?.by === by) this.back(id);
			return;
		}
		this.held = { ...this.held, [id]: { by, x, y, from: placeOf(t) } };
		this.after(id, SILENT_MS, () => this.back(id));
	}

	/** Lets it glide home, unless it stands somewhere new by now. */
	private back(id: string): void {
		const t = this.game.things.get(id);
		const h = this.held[id];
		if (!t || h.from !== placeOf(t)) return this.forget(id);
		this.held = { ...this.held, [id]: { ...h, back: true } };
		this.after(id, GLIDE_MS, () => this.forget(id));
	}

	private after(id: string, ms: number, then: () => void): void {
		clearTimeout(this.timers.get(id));
		this.timers.set(id, setTimeout(then, ms));
	}

	private forget(id: string): void {
		clearTimeout(this.timers.get(id));
		this.timers.delete(id);
		const { [id]: _, ...rest } = this.held;
		this.held = rest;
	}

	/** Forgets what the others hold. */
	stop(): void {
		for (const id of Object.keys(this.held)) this.forget(id);
	}
}
