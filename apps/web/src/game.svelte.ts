import type { LiveMessage } from '../worker/live';
import type { ClientMessage, ViewThing } from '../worker/protocol';
import { say, type Words } from '../worker/say';
import { GM, mapSize, type Kind } from '../worker/tree';
import { Connection } from './connection.svelte';
import { CELL, Desk, MIN } from './desk.svelte';
import { Pointers } from './pointers.svelte';
import { sheetSize } from './sheet/items';
import { t, told } from './text';
import { Together } from './together.svelte';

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
	readonly together: Together;
	readonly pointers: Pointers;
	things = $derived.by(() => new Map(this.conn.view?.things.map((x) => [x.id, x])));
	private readonly inside = $derived.by(() => {
		const out = new Map<string, ViewThing[]>();
		for (const x of this.things.values())
			if (x.parent) out.set(x.parent, [...(out.get(x.parent) ?? []), x]);
		return out;
	});
	selected = $derived.by(
		() => this.things.get(this.desk.selected) ?? this.things.get(this.conn.view?.room ?? '')
	);
	carried = $state<{ thing: ViewThing; x: number; y: number; over: string } | null>(null);
	/** A thing just made, whose name is ready to type. */
	made = $state('');
	/** The latest thing to tell this person. Numbered, so the same words again are news again. */
	notice = $state.raw<{ text: string; n: number } | null>(null);
	private notices = 0;
	private readonly ears = new Set<(by: string, m: LiveMessage) => void>();

	constructor(
		readonly id: string,
		person: string
	) {
		this.conn = new Connection(id);
		this.desk = new Desk(`harness-desk-${id}-${person}`);
		this.together = new Together(this.conn);
		this.pointers = new Pointers(this.conn, (words) => this.tell(words));
		this.conn.onNotice = (words) => this.tell(words);
		this.conn.onMessage = (m) => {
			if (m.t === 'made') {
				this.desk.selected = this.made = m.id;
				if (this.desk.narrow) this.desk.right = true;
			} else if (m.t === 'show') this.open(m.id);
			else if (m.t === 'saved')
				this.tell(say('Saved {name}. Start a room from it in the lobby.', { name: m.name }));
			else if (m.t === 'live') {
				this.together.hears(m.by, m.m);
				this.ears.forEach((ear) => ear(m.by, m.m));
			} else if (m.t === 'rtc') void this.pointers.take(m.m);
			else if (m.t === 'over') this.close();
			else if (m.t === 'file') download(`${m.name}.json`, m.json);
		};
	}

	/** Leaves the room. */
	close(): void {
		this.together.stop();
		this.pointers.stop();
		this.conn.close();
	}

	get me() {
		return this.conn.view!.me;
	}

	/** Changes something. It is kept and sent later when the room is away. */
	send(m: ClientMessage): void {
		this.notice = null;
		this.conn.send(m);
	}

	/** Asks for something that only means anything now, such as a roll. */
	ask(m: ClientMessage | { t: 'undo' } | { t: 'redo' }): void {
		this.notice = null;
		this.conn.ask(m);
	}

	/** Hears what others do right now, such as dragging a token, until the returned call. */
	hear(ear: (by: string, m: LiveMessage) => void): () => void {
		this.ears.add(ear);
		return () => this.ears.delete(ear);
	}

	tell(words: Words): void {
		const text = told(words);
		this.notice = { text: text.charAt(0).toUpperCase() + text.slice(1), n: ++this.notices };
	}

	/** A person's name, or the GM's for what is kept from players. */
	nameOf(id: string | undefined): string {
		if (!id) return t('Nobody');
		if (id === GM) return t('GM');
		return this.conn.view?.people.find((p) => p.id === id)?.name ?? id;
	}

	holds(id: string): ViewThing[] {
		return this.inside.get(id) ?? [];
	}

	open(id: string, at?: { x: number; y: number }): void {
		const thing = this.things.get(id);
		if (thing) this.desk.open(id, sheetSize(thing, this.holds(id)) ?? sizeOf(thing), at);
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
