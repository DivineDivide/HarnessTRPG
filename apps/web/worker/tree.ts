// Everything in a room is one kind of object, a Thing, in one tree. What a kind changes is
// its window on the page, the fields it starts with, and whether it is closed at first.

export const KINDS = ['room', 'scene', 'character', 'move', 'backpack', 'item', 'note'] as const;
export type Kind = (typeof KINDS)[number];

export interface Field {
	key: string;
	value: string | number;
	/** Shown as "12 of 15"; it caps nothing, since games differ on what may go past it. */
	max?: number;
}

/** Everyone, or only the people named. The GM always may, so an empty list is the GM alone. */
export type Who = 'all' | string[];

export interface Thing {
	id: string;
	kind: Kind;
	name: string;
	/** Unset on the room only. */
	parent?: string;
	/** Its cell, when its holder is a scene. */
	x?: number;
	y?: number;
	/** A person, or GM. Unset takes the holder's owner. */
	owner?: string;
	/** Who sees it is there; unset is whoever may look inside its holder. */
	seen?: string[];
	/** Who may look inside; unset is everyone, or for a backpack only its owner. */
	open?: Who;
	fields: Field[];
}

/** The owner that keeps a thing from being anyone's to take. No account can have this name. */
export const GM = 'GM';

export interface Viewer {
	id: string;
	gm: boolean;
}

/** Refused, with a reason to show the person who asked. */
export class TableError extends Error {}

export const MAX_THINGS = 1000;

/** What a person may pick up when nobody owns it. */
const LOOSE: ReadonlySet<Kind> = new Set<Kind>(['backpack', 'item', 'note']);

const START: Record<Kind, Field[]> = {
	room: [],
	scene: [
		{ key: 'Columns', value: 12 },
		{ key: 'Rows', value: 8 },
		{ key: 'Picture', value: '' }
	],
	character: [
		{ key: 'HP', value: 10, max: 10 },
		{ key: 'Picture', value: '' }
	],
	move: [{ key: 'Dice', value: '1d100' }],
	backpack: [],
	item: [],
	note: [
		{ key: 'Text', value: '' },
		{ key: 'Picture', value: '' }
	]
};

export const startFields = (kind: Kind): Field[] => START[kind].map((f) => ({ ...f }));

/** Finds a field whatever its capitals, so {firearms} reads Firearms. */
export const fieldOf = (t: { fields: Field[] }, key: string): Field | undefined =>
	t.fields.find((f) => f.key.toLowerCase() === key.trim().toLowerCase());

export function mapSize(scene: { fields: Field[] }): { columns: number; rows: number } {
	const size = (key: string, usual: number) => {
		const v = fieldOf(scene, key)?.value;
		return typeof v === 'number' ? Math.min(60, Math.max(1, Math.round(v))) : usual;
	};
	return { columns: size('Columns', 12), rows: size('Rows', 8) };
}

/** Random, because ids in order would tell a player how many things are hidden from them. */
export function newId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(10));
	return [...bytes].map((b) => (b % 36).toString(36)).join('');
}

export class Tree {
	private readonly things = new Map<string, Thing>();

	constructor(
		readonly rootId: string,
		things: Thing[]
	) {
		for (const t of things) this.things.set(t.id, t);
	}

	all(): Thing[] {
		return [...this.things.values()];
	}

	get(id: string): Thing {
		const t = this.things.get(id);
		if (!t) throw new TableError('That is gone.');
		return t;
	}

	children(id: string): Thing[] {
		return this.all().filter((t) => t.parent === id);
	}

	/** What holds it, nearest first, up to the room. */
	holders(t: Thing): Thing[] {
		const out: Thing[] = [];
		for (let p = t.parent; p; p = this.get(p).parent) out.push(this.get(p));
		return out;
	}

	private roomFor(more: number): void {
		if (this.things.size + more > MAX_THINGS)
			throw new TableError(`A room holds at most ${MAX_THINGS} things.`);
	}

	add(kind: Kind, name: string, parent: Thing, at?: { x: number; y: number }): Thing {
		this.roomFor(1);
		const t: Thing = { id: newId(), kind, name, fields: startFields(kind) };
		this.place(t, parent, at);
		return t;
	}

	move(t: Thing, to: Thing, at?: { x: number; y: number }): void {
		if (!t.parent) throw new TableError("The room can't be moved.");
		if (t === to || this.holders(to).includes(t))
			throw new TableError(`${t.name} can't go inside itself.`);
		// Handed over, it becomes its new holder's. A character stays its player's anywhere.
		if (t.parent !== to.id && t.kind !== 'character' && this.ownerOf(to)) delete t.owner;
		this.place(t, to, at);
	}

	/** A copy of it and everything inside, beside the original. */
	copy(t: Thing): Thing {
		if (!t.parent) throw new TableError("The room can't be copied.");
		const inside = this.all().filter((x) => this.holders(x).includes(t));
		this.roomFor(inside.length + 1);
		const ids = new Map([t, ...inside].map((x) => [x.id, newId()]));
		for (const x of inside)
			this.put({ ...structuredClone(x), id: ids.get(x.id)!, parent: ids.get(x.parent!)! });
		const made: Thing = { ...structuredClone(t), id: ids.get(t.id)! };
		this.place(made, this.get(t.parent));
		return made;
	}

	/** Removes it and everything inside. */
	remove(t: Thing): void {
		if (!t.parent) throw new TableError("The room can't be removed.");
		for (const x of this.all().filter((x) => this.holders(x).includes(t))) this.things.delete(x.id);
		this.things.delete(t.id);
	}

	/** Last among its new holder's things, on the cell asked for or the first free one. */
	private place(t: Thing, parent: Thing, at?: { x: number; y: number }): void {
		const same = t.parent === parent.id;
		if (parent.kind !== 'scene') {
			delete t.x;
			delete t.y;
		} else if (at) {
			const { columns, rows } = mapSize(parent);
			const cell = (n: number, size: number) => Math.min(size - 1, Math.max(0, Math.trunc(n) || 0));
			t.x = cell(at.x, columns);
			t.y = cell(at.y, rows);
		} else if (!same || t.x === undefined || !this.things.has(t.id)) {
			Object.assign(t, this.freeCell(parent));
		}
		t.parent = parent.id;
		if (!same) this.things.delete(t.id);
		this.put(t);
	}

	private freeCell(scene: Thing): { x: number; y: number } {
		const { columns, rows } = mapSize(scene);
		const taken = new Set(this.children(scene.id).map((t) => `${t.x},${t.y}`));
		for (let y = 0; y < rows; y++)
			for (let x = 0; x < columns; x++) if (!taken.has(`${x},${y}`)) return { x, y };
		return { x: 0, y: 0 };
	}

	private put(t: Thing): void {
		this.things.set(t.id, t);
	}

	/** Its own owner, or its nearest holder's. */
	ownerOf(t: Thing): string | undefined {
		return [t, ...this.holders(t)].find((x) => x.owner)?.owner;
	}

	/** Nobody's: no owner on it or around it, and not on a character. */
	private free(t: Thing): boolean {
		const holders = this.holders(t);
		return !this.ownerOf(t) && holders.every((x) => x.kind !== 'character');
	}

	/**
	 * Sees that it is there. A person's own thing stays in view wherever the GM puts it, so
	 * a character walked into a hidden scene doesn't vanish from its player.
	 */
	sees(v: Viewer, t: Thing): boolean {
		if (v.gm || !t.parent) return true;
		if (t.seen && !t.seen.includes(v.id)) return false;
		return t.owner === v.id || this.opens(v, this.get(t.parent));
	}

	openTo(t: Thing): Who {
		return t.open ?? (t.kind === 'backpack' ? [] : 'all');
	}

	/** Sees its fields and what it holds. */
	opens(v: Viewer, t: Thing): boolean {
		if (v.gm) return true;
		if (!this.sees(v, t)) return false;
		const open = this.openTo(t);
		return this.ownerOf(t) === v.id || open === 'all' || open.includes(v.id);
	}

	/** Its owner's to change. */
	edits(v: Viewer, t: Thing): boolean {
		return v.gm || (this.ownerOf(t) === v.id && this.sees(v, t));
	}

	/** May move it: its owner, or for a loose thing nobody owns, anyone who may look inside. */
	takes(v: Viewer, t: Thing): boolean {
		if (!t.parent) return false;
		return this.edits(v, t) || (LOOSE.has(t.kind) && this.free(t) && this.opens(v, t));
	}

	/** Something inside that this person sees but may not open: owning it would open it. */
	closedInside(v: Viewer, t: Thing): Thing | undefined {
		return this.all().find(
			(x) => this.holders(x).includes(t) && this.sees(v, x) && !this.opens(v, x)
		);
	}

	/** May press a Move: its owner, or anyone when it lies in the room, a scene or a loose thing. */
	uses(v: Viewer, t: Thing): boolean {
		return t.kind === 'move' && (this.edits(v, t) || (this.free(t) && this.sees(v, t)));
	}
}
