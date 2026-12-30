import { keepOn } from 'engine/board';
import type { LiveMessage } from '../worker/live';
import type { AboutClaude, ClientMessage, Offers, ViewThing } from '../worker/protocol';
import { say, type Words } from '../worker/say';
import { GM, mapSize, type Kind } from '../worker/tree';
import { kindOf } from './chat/lines';
import { Connection, type Line } from './connection.svelte';
import { CELL, Desk, MIN } from './desk.svelte';
import { save } from './files/save';
import { Taking } from './files/taking.svelte';
import { gapAt, type Gap } from './order';
import { Pointers } from './pointers.svelte';
import { squaresOf, Tokens, type Spot } from './scene/tokens.svelte';
import { sheetSize } from './sheet/items';
import { t, told } from './text';
import { Together } from './together.svelte';
import { indexOf } from './kinds/text/lists';

interface Landing {
	/** A thing's id, or the playground. */
	on: string;
	/** The square it would stand on, and where it hangs over the map until then. */
	cell?: Spot;
	at?: Spot;
	/** In the scene, but off its map. */
	tray?: true;
	/** Between which of the things held there. */
	gap?: Gap;
}

interface Carried {
	thing: ViewThing;
	x: number;
	y: number;
	/** Where on the token it was taken hold of, in squares. */
	hold: Spot;
	/** The thing it would go into, unless it is that one's tray. */
	over: string;
	land: Landing | null;
}

export const PLAYGROUND = '@playground';
/** The height of a scene's tray with one row in it. */
const TRAY = 84;

const SIZE: Record<Kind, [number, number]> = {
	room: [380, 320],
	scene: [420, 320],
	character: [360, 440],
	move: [300, 200],
	backpack: [340, 260],
	item: [320, 260],
	note: [360, 300]
};

/** What a scene's tray offers of the things beside the scene: a box there is for putting things in. */
const STANDS: ReadonlySet<Kind> = new Set<Kind>(['character', 'item']);

/** What takes in a thing dropped on its token or icon. */
const TAKES_IN: ReadonlySet<Kind> = new Set<Kind>(['character', 'backpack']);

/** What every part of the room page shares: the room's things, this person's desk, and the drag. */
export class Game {
	readonly conn: Connection;
	readonly desk: Desk;
	readonly together: Together;
	readonly pointers: Pointers;
	readonly tokens = new Tokens(this);
	/** What sends the changes that are still being gathered into one, such as presses of +. */
	readonly gathering = new Set<() => void>();
	/** A file someone is about to add. */
	readonly taking = new Taking((words) => this.tell(words));
	things = $derived.by(() => new Map(this.conn.view?.things.map((x) => [x.id, x])));
	/** Every table this person was sent, by what a text calls it. */
	tables = $derived(indexOf(this.things.values()));
	private readonly inside = $derived.by(() => {
		const out = new Map<string, ViewThing[]>();
		for (const x of this.things.values())
			if (x.parent) out.set(x.parent, [...(out.get(x.parent) ?? []), x]);
		return out;
	});
	selected = $derived.by(
		() => this.things.get(this.desk.selected) ?? this.things.get(this.conn.view?.room ?? '')
	);
	/**
	 * The window in front; of two as high, the later. The desk also keeps those of things that are
	 * gone, which don't show.
	 */
	front = $derived.by(() =>
		this.desk.wins
			.filter((w) => this.things.has(w.id))
			.sort((a, b) => a.z - b.z)
			.at(-1)
	);
	/** The sheet in front is being arranged, so the keys are for its fields. */
	onFields = $derived.by(() => !!this.desk.arranging && this.front?.id === this.desk.arranging);
	carried = $state<Carried | null>(null);
	/** A thing just made, whose name is ready to type. */
	made = $state('');
	/** The latest thing to tell this person. Numbered, so the same words again are news again. */
	notice = $state.raw<{ text: string; n: number } | null>(null);
	/** What the table that was last searched may add from its source. */
	offers = $state.raw<{ of: string; offers: Offers } | null>(null);
	/** What is being typed in the chat, and to whom. It outlives the pane it is typed in. */
	readonly typing = $state({ text: '', as: '', to: '', wrong: '' });
	/** The time of the last line this person had before them. */
	private readTo = $state(0);
	/** What was said and rolled since. What was only done is not worth a number. */
	unread = $derived.by(() => {
		const { kinds } = this.desk;
		return this.conn.log.filter((l) => {
			const kind = kindOf(l);
			return kind !== 'action' && kinds[kind] && l.at > this.readTo;
		}).length;
	});
	/** A roll that came while the chat was out of sight, to show in passing. */
	passing = $state.raw<Line | null>(null);
	/** The key this page just made for its person's Claude. The room can't say it again. */
	key = $state('');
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
			this.tokens.hears(m);
			if (m.t === 'full' && !this.readTo) this.read();
			else if (m.t === 'change' && m.log.length) this.heard();
			if (m.t === 'made') {
				this.desk.selected = m.id;
				// Its name would take the cursor, and the next paste with it.
				if (m.pasted) return;
				// Its name is typed in the detail.
				if (!m.named) this.desk.chat = false;
				if (m.named) this.open(m.id);
				else this.made = m.id;
				if (this.desk.narrow) this.desk.right = !m.named;
			} else if (m.t === 'show') this.open(m.id);
			else if (m.t === 'saved')
				this.tell(say('Saved {name}. Start a room from it in the lobby.', { name: m.name }));
			else if (m.t === 'key') this.key = m.key;
			else if (m.t === 'offers') this.offers = m;
			else if (m.t === 'live') {
				this.together.hears(m.by, m.m);
				this.ears.forEach((ear) => ear(m.by, m.m));
			} else if (m.t === 'rtc') void this.pointers.take(m.m);
			else if (m.t === 'over') this.close();
			else if (m.t === 'file') void this.save(m.name, m.json);
		};
	}

	private async save(name: string, text: string): Promise<void> {
		const gone = await save(name, text).catch(() => say('The file was not saved. Try again.'));
		if (gone) this.tell(gone);
	}

	/** Leaves the room. */
	close(): void {
		this.together.stop();
		this.tokens.stop();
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
	ask(
		m: ClientMessage | AboutClaude | { t: 'undo' } | { t: 'redo' },
		heard?: (error?: Words) => void
	): void {
		// A bonus die set just now must count in the roll.
		for (const go of this.gathering) go();
		this.notice = null;
		this.conn.ask(m, heard);
	}

	/** Whether the chat is before this person's eyes. */
	get chatting(): boolean {
		return this.desk.right && this.desk.chat;
	}

	/** Everything in the chat so far has been before them. */
	read(): void {
		this.readTo = this.conn.log.at(-1)?.at ?? 0;
		this.passing = null;
	}

	private heard(): void {
		const last = this.conn.log.at(-1)!;
		if (this.chatting) this.read();
		else if (last.kind === 'dice') this.passing = last;
	}

	/** Hears what others do right now, such as dragging a token, until the returned call. */
	hear(ear: (by: string, m: LiveMessage) => void): () => void {
		this.ears.add(ear);
		return () => this.ears.delete(ear);
	}

	/** What the room says, as a sentence that stands by itself. */
	worded(words: Words): string {
		const text = told(words);
		return text.charAt(0).toUpperCase() + text.slice(1);
	}

	tell(words: Words): void {
		this.notice = { text: this.worded(words), n: ++this.notices };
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

	/** What is off a scene's map and could stand on it, for whoever may put it there. */
	tray(scene: ViewThing): ViewThing[] {
		const off = this.holds(scene.id).filter((x) => x.x === undefined);
		const near = this.holds(scene.parent ?? '').filter((x) => STANDS.has(x.kind));
		return [...off, ...near].filter((x) => x.take);
	}

	/** How big a thing's window opens: a scene's just holds its map. */
	private sizeOf(t: ViewThing): [number, number] {
		if (t.kind !== 'scene' || !t.inside) return SIZE[t.kind];
		const { columns, rows } = mapSize(t);
		const tray = this.tray(t).length ? TRAY : 0;
		return [columns * CELL + 2, rows * CELL + MIN.title + 2 + tray];
	}

	/** A window that just held its map still does, now that a tray is under it or gone. */
	refit(scene: ViewThing): void {
		const win = this.desk.win(scene.id);
		const [, h] = this.sizeOf(scene);
		const grows = this.tray(scene).length > 0;
		if (win?.h !== h + (grows ? -TRAY : TRAY)) return;
		if (!grows || win.y + h <= this.desk.height) win.h = h;
	}

	open(id: string, at?: { x: number; y: number }): void {
		const thing = this.things.get(id);
		if (thing) this.desk.open(id, sheetSize(thing, this.holds(id)) ?? this.sizeOf(thing), at);
	}

	/** Among icons, only a character or a backpack takes in what is dropped on its middle. */
	private goesInto(hit: Element, x: number): boolean {
		const icon = hit.closest<HTMLElement>('[data-drop]')!;
		const kind = this.things.get(icon.dataset.drop!)?.kind;
		const { left, width } = icon.getBoundingClientRect();
		const middle = Math.abs((x - left) / width - 0.5) < 0.25;
		return !!icon.closest('[data-order] *') && middle && TAKES_IN.has(kind!);
	}

	/** The place among these icons where it would stand, or null where it stands already. */
	private between(icons: HTMLElement, thing: ViewThing, x: number, y: number): Landing | null {
		const all = [...icons.querySelectorAll<HTMLElement>('[data-drop]')].map((el) => {
			const { left, right, top, bottom } = el.getBoundingClientRect();
			return { id: el.dataset.drop!, left, right, top, bottom };
		});
		const here = all.findIndex((b) => b.id === thing.id);
		const gap = gapAt(
			all.filter((b) => b.id !== thing.id),
			x,
			y
		);
		if (here >= 0 && (!gap || gap.before === (all[here + 1]?.id ?? null))) return null;
		return { on: icons.dataset.order!, gap };
	}

	/** What a dragged thing would land on at this point of the screen. */
	private landing({ thing, x, y, hold }: Omit<Carried, 'over' | 'land'>): Landing | null {
		const hit = document.elementFromPoint(x, y);
		const tray = hit?.closest<HTMLElement>('[data-tray]');
		if (tray) return { on: tray.dataset.tray!, tray: true };
		const icons = hit?.closest<HTMLElement>('[data-order]');
		if (icons && !this.goesInto(hit!, x)) return this.between(icons, thing, x, y);
		let el = hit?.closest<HTMLElement>('[data-drop]');
		const map = el?.closest<HTMLElement>('[data-map]');
		if (el && map && el !== map) {
			const into = TAKES_IN.has(this.things.get(el.dataset.drop!)!.kind);
			// On a map things stand side by side: walking up to someone isn't climbing into their
			// pockets, and only a character or a backpack takes in what is dropped on its token.
			if (el.dataset.drop === thing.id || thing.kind === 'character' || !into) el = map;
		}
		if (!el || el.dataset.drop === thing.id) return null;
		if (el !== map) return { on: el.dataset.drop! };
		const scene = this.things.get(el.dataset.drop!)!;
		const { columns, rows } = mapSize(scene);
		const size = squaresOf(thing, mapSize(scene));
		const r = el.getBoundingClientRect();
		const along = (at: number, length: number, count: number, held: number) => {
			const n = (at / length) * count;
			// Dropped by the square it is held by, whatever part of that square it is.
			const square = Math.max(0, Math.min(size - 1, Math.floor(held)));
			return {
				at: keepOn(n - held, size, count),
				cell: keepOn(Math.max(0, Math.min(count - 1, Math.floor(n))) - square, size, count)
			};
		};
		const across = along(x - r.left, r.width, columns, hold.x);
		const down = along(y - r.top, r.height, rows, hold.y);
		return {
			on: scene.id,
			cell: { x: across.cell, y: down.cell },
			at: { x: across.at, y: down.at }
		};
	}

	carry(thing: ViewThing, x: number, y: number, hold: Spot = { x: 0.5, y: 0.5 }): void {
		const land = this.landing({ thing, x, y, hold });
		const stays = land?.tray || (land?.gap && land.on === thing.parent);
		this.carried = { thing, x, y, hold, land, over: stays ? '' : (land?.on ?? '') };
		if (land?.at && land.on === thing.parent) this.tokens.drag(thing, land.at);
	}

	drop(): void {
		if (!this.carried) return;
		const { thing, x, y } = this.carried;
		const land = this.landing(this.carried);
		if (!land) return;
		if (land.on === PLAYGROUND) {
			const r = document.querySelector(`[data-drop="${PLAYGROUND}"]`)!.getBoundingClientRect();
			this.open(thing.id, { x: x - r.left, y: y - r.top });
		} else if (land.tray) {
			const lies = this.tray(this.things.get(land.on)!).some((x) => x.id === thing.id);
			if (!lies) this.send({ t: 'offMap', id: thing.id, to: land.on });
		} else if (land.cell && land.on === thing.parent) {
			this.tokens.put(thing, land.cell);
		} else if (land.gap || land.on !== thing.parent) {
			const before = land.gap && { before: land.gap.before };
			this.send({ t: 'move', id: thing.id, to: land.on, ...land.cell, ...before });
			delete this.desk.folded[land.on];
		}
	}

	/** The drag is over, dropped or not: after the move, so that nobody sees it go back first. */
	letGo(): void {
		this.carried = null;
		this.tokens.release();
	}
}
