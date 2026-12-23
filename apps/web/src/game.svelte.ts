import type { ClientMessage, ViewThing } from '../worker/protocol';
import { mapSize, type Kind } from '../worker/tree';
import { Connection } from './connection.svelte';
import { CELL, Desk, MIN } from './desk.svelte';

interface Landing {
	/** A thing's id, or the playground. */
	on: string;
	cell?: { x: number; y: number };
}

export const PLAYGROUND = '@playground';

const SIZE: Record<Kind, [number, number]> = {
	room: [380, 320],
	scene: [420, 320],
	character: [360, 440],
	move: [300, 200],
	backpack: [340, 260],
	item: [320, 260],
	note: [360, 300]
};

/** How big a thing's window opens: a scene's just holds its map. */
function sizeOf(t: ViewThing): [number, number] {
	if (t.kind !== 'scene' || !t.inside) return SIZE[t.kind];
	const { columns, rows } = mapSize(t);
	return [columns * CELL + 2, rows * CELL + MIN.title + 2];
}

/** What every part of the room page shares: the room's things, this person's desk, and the drag. */
export class Game {
	readonly conn: Connection;
	readonly desk: Desk;
	things = $derived.by(() => new Map(this.conn.view?.things.map((t) => [t.id, t])));
	private readonly inside = $derived.by(() => {
		const out = new Map<string, ViewThing[]>();
		for (const t of this.things.values())
			if (t.parent) out.set(t.parent, [...(out.get(t.parent) ?? []), t]);
		return out;
	});
	selected = $derived.by(
		() => this.things.get(this.desk.selected) ?? this.things.get(this.conn.view?.room ?? '')
	);
	carried = $state<{ thing: ViewThing; x: number; y: number; over: string } | null>(null);
	/** A thing just made, whose name is ready to type. */
	made = $state('');
	/** Good news, shown until the next. */
	note = $state('');

	constructor(room: string, person: string) {
		this.conn = new Connection(room, person);
		this.desk = new Desk(`harness-desk-${room}-${person}`);
		this.conn.onMessage = (m) => {
			if (m.t === 'made') {
				this.desk.selected = this.made = m.id;
				if (this.desk.narrow) this.desk.right = true;
			} else if (m.t === 'show') this.open(m.id);
			else if (m.t === 'saved') this.note = `Saved ${m.name}. Start a room from it in the lobby.`;
			else if (m.t === 'file') download(`${m.name}.json`, m.json);
		};
	}

	get me() {
		return this.conn.view!.me;
	}

	send(m: ClientMessage): void {
		this.note = '';
		this.conn.send(m);
	}

	holds(id: string): ViewThing[] {
		return this.inside.get(id) ?? [];
	}

	open(id: string, at?: { x: number; y: number }): void {
		const t = this.things.get(id);
		if (t) this.desk.open(id, sizeOf(t), at);
	}

	/** What a dragged thing would land on at this point of the screen. */
	private landing(thing: ViewThing, x: number, y: number): Landing | null {
		let el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
		const map = el?.closest<HTMLElement>('[data-map]');
		if (el && map && el !== map) {
			const target = this.things.get(el.dataset.drop!)?.kind;
			const into = target === 'character' || target === 'backpack';
			// On a map things stand side by side: walking up to someone isn't climbing into their
			// pockets, and only a character or a backpack takes in what is dropped on its token.
			if (el.dataset.drop === thing.id || thing.kind === 'character' || !into) el = map;
		}
		if (!el || el.dataset.drop === thing.id) return null;
		if (el !== map) return { on: el.dataset.drop! };
		const r = el.getBoundingClientRect();
		const [columns, rows] = el.dataset.map!.split('x').map(Number);
		const cell = (at: number, size: number, count: number) =>
			Math.min(count - 1, Math.max(0, Math.floor((at / size) * count)));
		return {
			on: el.dataset.drop!,
			cell: { x: cell(x - r.left, r.width, columns), y: cell(y - r.top, r.height, rows) }
		};
	}

	carry(thing: ViewThing, x: number, y: number): void {
		this.carried = { thing, x, y, over: this.landing(thing, x, y)?.on ?? '' };
	}

	drop(): void {
		if (!this.carried) return;
		const { thing, x, y } = this.carried;
		this.carried = null;
		const land = this.landing(thing, x, y);
		if (!land) return;
		if (land.on === PLAYGROUND) {
			const r = document.querySelector(`[data-drop="${PLAYGROUND}"]`)!.getBoundingClientRect();
			this.open(thing.id, { x: x - r.left, y: y - r.top });
		} else if (land.cell || land.on !== thing.parent) {
			this.send({ t: 'move', id: thing.id, to: land.on, ...land.cell });
			delete this.desk.folded[land.on];
		}
	}
}

function download(name: string, text: string): void {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
	a.download = name;
	a.click();
	URL.revokeObjectURL(a.href);
}
