// Everything in a room is one kind of object, a Thing, in one tree. What a kind changes is
// its window on the page, the fields it starts with, and whether it is closed at first.
import { across, keepOn } from 'engine/board';
import { apply, diff, type Op } from 'engine/sync';
import { fieldOf, valueOf, type Field, type FieldData, type Fixed, type Tab } from './fields';
import { LIMITS, TableError } from './limits';
import { say } from './say';
import type { Spot } from './spots';

export const KINDS = ['room', 'scene', 'character', 'move', 'backpack', 'item', 'note'] as const;
export type Kind = (typeof KINDS)[number];

/** Everyone, or only the people named. The GM always may, so an empty list is the GM alone. */
export type Who = 'all' | string[];

export interface ThingData {
	id: string;
	kind: Kind;
	name: string;
	/** Its place among all things, lowest first. Never sent: gaps would tell of hidden things. */
	n: number;
	/** Unset on the room only. */
	parent?: string;
	/** Its cell, when its holder is a scene; without one there, it is off the map. */
	x?: number;
	y?: number;
	/** A person, or GM. Unset takes the holder's owner. */
	owner?: string;
	/** Who sees it is there; unset is whoever may look inside its holder. */
	seen?: string[];
	/** Who may look inside; unset is everyone, or for a backpack only its owner. */
	open?: Who;
	/** On a scene, who besides the GM may move the group to it and to any scene inside it. */
	lead?: Who;
	/** On a scene, when the group last came: the highest is where it is. Never sent. */
	visited?: number;
	/** When it was marked on its scene's map, the highest there being last; below 0, taken off. Never sent. */
	marked?: number;
	fields: FieldData[];
	/** The tabs of its sheet, once arranged. */
	tabs?: Tab[];
	/** Its place on its holder's sheet. */
	spot?: Spot;
}
/** Read only: what changes a thing goes through `Tree.edit`, or the room would not save it. */
export type Thing = Fixed<ThingData>;

/** The owner that keeps a thing from being anyone's to take. No account can have this name. */
export const GM = 'GM';

export interface Viewer {
	id: string;
	gm: boolean;
}

/** What a change did, and what takes it back. */
export interface Step {
	done: Op[];
	undo: Op[];
}

/** What a person may pick up when nobody owns it. */
const LOOSE: ReadonlySet<Kind> = new Set<Kind>(['backpack', 'item', 'note']);

type Start = Omit<FieldData, 'id'>;
const picture: Start = { label: 'Picture', kind: 'image', value: '' };
const START: Record<Kind, Start[]> = {
	room: [],
	scene: [
		{ label: 'Columns', kind: 'number', value: 12 },
		{ label: 'Rows', kind: 'number', value: 8 },
		picture
	],
	character: [
		{ label: 'HP', kind: 'resource', value: { cur: 10, max: 10 } },
		{ label: 'Notes', kind: 'text', value: '' },
		picture,
		// The ready table: `things.add` gives it its columns, which count by the room's clock.
		{ label: 'Statuses', kind: 'table', columns: [], value: [] }
	],
	move: [{ label: 'Dice', kind: 'text', value: '1d100' }],
	backpack: [],
	item: [],
	note: [{ label: 'Text', kind: 'text', value: '' }, picture]
};

export const startFields = (kind: Kind): FieldData[] =>
	START[kind].map((f) => ({ id: newId(), ...structuredClone(f) }));

export function mapSize(scene: { fields: readonly Field[] }): { columns: number; rows: number } {
	const size = (label: string, usual: number) => {
		const f = fieldOf(scene, label);
		if (f?.kind !== 'number') return usual;
		return Math.min(60, Math.max(1, Math.round(valueOf(f) as number)));
	};
	return { columns: size('Columns', 12), rows: size('Rows', 8) };
}

/** How many squares across its token stands: its Size. */
export function spanOf(t: { fields: readonly Field[] }): number {
	const f = fieldOf(t, 'Size');
	return across(f?.kind === 'number' ? valueOf(f) : 1);
}

let randomByte = () => crypto.getRandomValues(new Uint8Array(1))[0];

/** Random, because ids in order would tell a player how many things are hidden from them. */
export function newId(): string {
	return Array.from({ length: 10 }, () => (randomByte() % 36).toString(36)).join('');
}

/** Does `act` with ids that one seed always makes the same: a draft is tried again and again. */
export function sameIds<T>(seed: string, act: () => T): T {
	const [a, b, c, d] = [0, 1, 2, 3];
	const s = new Int32Array([0x9e3779b9, 0x243f6a88, 0xb7e15162, 1]);
	// The generator sfc32, which takes the seed in a letter at a time.
	const next = () => {
		const out = (s[a] + s[b] + s[d]) | 0;
		s[d]++;
		s[a] = s[b] ^ (s[b] >>> 9);
		s[b] = s[c] + (s[c] << 3);
		s[c] = ((s[c] << 21) | (s[c] >>> 11)) + out;
		return out >>> 24;
	};
	for (const letter of `${seed}${' '.repeat(16)}`) {
		s[a] ^= letter.codePointAt(0)!;
		next();
	}
	const random = randomByte;
	randomByte = next;
	try {
		return act();
	} finally {
		randomByte = random;
	}
}

/**
 * A field whose references to things in `ids` name their new ids instead, and those to one
 * field, `id!field` there, that one's. A reference to a thing is always written with a ! after
 * it, so the words people typed are left alone.
 */
export function refer(f: Field, ids: ReadonlyMap<string, string>): FieldData {
	const swap = (s: string) =>
		s.replace(
			/([\w-]+)!([\w-]*)/g,
			(all, id: string, field: string) =>
				ids.get(all) ?? (ids.has(id) ? `${ids.get(id)}!${field}` : all)
		);
	const { label, value, ...rest } = structuredClone(f) as FieldData;
	const rows = f.kind === 'table' ? (valueOf({ kind: 'table', value }) ?? []) : undefined;
	for (const r of rows ?? []) if (r.link) r.link.table = swap(r.link.table);
	return { ...JSON.parse(swap(JSON.stringify(rest))), label, value: rows ?? value };
}

export class Tree {
	private readonly things = new Map<string, Thing>();
	/** Each thing touched since the last `settle`, as it was; undefined was not there. */
	private readonly was = new Map<string, Thing | undefined>();
	/** What was changed, or copied to be, since the last `pause`. */
	private readonly copied = new Set<string>();
	private last = 0;
	/** How many squares across a thing stands; a table answers for a Size that is a formula. */
	span: (t: Thing) => number = spanOf;

	constructor(
		readonly rootId: string,
		things: Iterable<Thing>
	) {
		for (const t of things) {
			this.things.set(t.id, t);
			this.last = Math.max(this.last, t.n);
		}
	}

	/** In order. */
	all(): Thing[] {
		return [...this.things.values()].sort((a, b) => a.n - b.n);
	}

	get size(): number {
		return this.things.size;
	}

	find(id: string): Thing | undefined {
		return this.things.get(id);
	}

	get(id: string): Thing {
		const t = this.things.get(id);
		if (!t) throw new TableError(say('That is gone.'));
		return t;
	}

	children(id: string): Thing[] {
		return this.all().filter((t) => t.parent === id);
	}

	/** What holds it, nearest first, up to the room. */
	holders(t: Thing): Thing[] {
		const out: Thing[] = [];
		for (let p = this.now(t).parent; p; p = this.get(p).parent) out.push(this.get(p));
		return out;
	}

	/** A thing read before a change is answered for as it stands after it. */
	private now(t: Thing): Thing {
		return this.things.get(t.id) ?? t;
	}

	/**
	 * The thing to change. It is a copy that takes the old one's place, so whoever still holds
	 * the old one, such as a view already sent, sees no change in it.
	 */
	edit(t: Thing): ThingData {
		const now = this.get(t.id);
		if (this.copied.has(t.id)) return now as ThingData;
		const copy = structuredClone(now) as ThingData;
		this.put(copy);
		return copy;
	}

	/** The changes so far stay part of one step, but the next is made to new copies, as if first. */
	pause(): void {
		this.copied.clear();
	}

	private put(t: ThingData): void {
		if (!this.was.has(t.id)) this.was.set(t.id, this.things.get(t.id));
		this.copied.add(t.id);
		this.things.set(t.id, t);
	}

	private drop(id: string): void {
		if (!this.was.has(id)) this.was.set(id, this.things.get(id));
		this.copied.add(id);
		this.things.delete(id);
	}

	/** Whether it is amid a change: what is worked out now may be old a line later. */
	get changing(): boolean {
		return this.copied.size > 0;
	}

	/** The things touched since the last `settle`, as they are now; undefined is gone. */
	touched(): [string, Thing | undefined][] {
		return [...this.was.keys()]
			.map((id): [string, Thing | undefined] => [id, this.things.get(id)])
			.filter(([id, now]) => now || this.was.get(id));
	}

	/** What changed since the last `settle`. */
	step(): Step {
		const out: Step = { done: [], undo: [] };
		for (const [id, now] of this.touched()) {
			const was = this.was.get(id);
			const p = ['things', id];
			if (was && now) {
				diff(was, now, p, out.done);
				diff(now, was, p, out.undo);
			} else {
				out.done.push(now ? { k: 'set', p, v: now } : { k: 'del', p });
				out.undo.push(was ? { k: 'set', p, v: was } : { k: 'del', p });
			}
		}
		return out;
	}

	/** Keeps the changes: the next step starts here. */
	settle(): void {
		this.copied.clear();
		this.was.clear();
	}

	/** Takes back every change since the last `settle`. */
	rollback(): void {
		for (const [id, was] of this.was) {
			if (was) this.things.set(id, was);
			else this.things.delete(id);
		}
		this.copied.clear();
		this.was.clear();
	}

	/** The things that ops name, to change by `apply`; `land` puts them back. */
	lift(ops: Op[]): Record<string, ThingData> {
		const ids = new Set(ops.map((op) => op.p[1]).filter((id) => this.things.has(id)));
		return Object.fromEntries(
			[...ids].map((id) => [id, structuredClone(this.get(id)) as ThingData])
		);
	}

	land(lifted: Record<string, ThingData>, ops: Op[]): void {
		const root = { things: lifted };
		const before = Object.keys(lifted);
		for (const op of ops) apply(root, op);
		for (const id of before) if (!root.things[id]) this.drop(id);
		for (const t of Object.values(root.things)) this.put(t);
		if (this.size > LIMITS.things || !this.whole())
			throw new TableError(say("It can't be taken back: what it needs has changed since."));
	}

	/** Whether every thing hangs from the room. */
	private whole(): boolean {
		for (const t of this.things.values()) {
			let up: Thing | undefined = t;
			for (let i = 0; up?.parent && i <= this.size; i++) up = this.things.get(up.parent);
			if (up?.id !== this.rootId) return false;
		}
		return true;
	}

	private roomFor(more: number): void {
		if (this.size + more > LIMITS.things)
			throw new TableError(say('A room holds at most {n} things.', { n: LIMITS.things }));
	}

	add(kind: Kind, name: string, parent: Thing, at?: { x: number; y: number }): ThingData {
		this.roomFor(1);
		const t: ThingData = { id: newId(), kind, name, n: 0, fields: startFields(kind) };
		this.place(t, parent, at);
		this.put(t);
		return t;
	}

	move(t: Thing, to: Thing, at?: { x: number; y: number }): ThingData {
		if (!t.parent) throw new TableError(say("The room can't be moved."));
		if (t.id === to.id || this.holders(to).some((h) => h.id === t.id))
			throw new TableError(say("{thing} can't go inside itself.", { thing: t.name }));
		const moved = this.edit(t);
		if (moved.parent !== to.id) this.handOver(moved, to);
		this.place(moved, to, at);
		return moved;
	}

	/** Handed over, it becomes its new holder's. A character stays its player's anywhere. */
	private handOver(t: ThingData, to: Thing): void {
		if (t.kind !== 'character' && this.ownerOf(to)) delete t.owner;
	}

	/** Puts it before another that its holder holds, or last. */
	order(t: Thing, next?: Thing): void {
		const moved = this.edit(t);
		moved.n = ++this.last;
		if (!next) return;
		const beside = this.children(t.parent!).filter((x) => x.id !== t.id);
		const at = beside.findIndex((x) => x.id === next.id);
		const from = beside[at - 1]?.n ?? next.n - 2;
		const n = (from + next.n) / 2;
		if (from < n && n < next.n) moved.n = n;
		else {
			// Halved some fifty times, the gap is used up: those after it move on instead.
			for (const x of beside.slice(at)) this.edit(x).n = ++this.last;
		}
	}

	/**
	 * A copy of it and everything inside, beside the original or in `to`. What names a copied thing
	 * names its copy.
	 */
	copy(t: Thing, to?: Thing): ThingData {
		if (!t.parent) throw new TableError(say("The room can't be copied."));
		const inside = this.inside(t);
		const ids = new Map([t, ...inside].map((x) => [x.id, newId()]));
		const twin = (x: Thing): ThingData => ({
			...(structuredClone(x) as ThingData),
			id: ids.get(x.id)!,
			parent: ids.get(x.parent!) ?? x.parent,
			fields: x.fields.map((f) => refer(f, ids)),
			visited: undefined,
			marked: undefined
		});
		const parent = to ?? this.get(t.parent);
		const made = this.graft([t, ...inside].map(twin), parent);
		if (parent.id !== t.parent) this.handOver(made, parent);
		else if (t.x === undefined) this.offMap(made);
		return made;
	}

	/** Adds things that are in no room yet, the first of which holds the rest. */
	graft([top, ...inside]: ThingData[], parent: Thing): ThingData {
		this.roomFor(inside.length + 1);
		this.place(top, parent);
		this.put(top);
		for (const x of inside) this.put({ ...x, n: ++this.last });
		return top;
	}

	/** Removes it and everything inside. */
	remove(t: Thing): void {
		if (!t.parent) throw new TableError(say("The room can't be removed."));
		for (const x of this.inside(t)) this.drop(x.id);
		this.drop(t.id);
	}

	/** Everything in it, however deep. */
	private inside(t: Thing): Thing[] {
		return this.all().filter((x) => this.holders(x).some((h) => h.id === t.id));
	}

	/** Last among its new holder's things, on the cell asked for or the first free one. */
	private place(t: ThingData, parent: Thing, at?: { x: number; y: number }): void {
		const same = t.parent === parent.id && this.things.has(t.id);
		if (parent.kind !== 'scene') {
			delete t.x;
			delete t.y;
		} else if (at) {
			Object.assign(t, this.kept(t, parent, at));
		} else if (!same || t.x === undefined) {
			Object.assign(t, this.freeCell(parent, t));
		}
		t.parent = parent.id;
		if (same) return;
		t.n = ++this.last;
		delete t.spot;
		delete t.marked;
	}

	/** Leaves it in its scene, but nowhere on the map. */
	offMap(t: ThingData): void {
		delete t.x;
		delete t.y;
		delete t.marked;
	}

	/** The square nearest to that one where all of it is on the scene's map. */
	private kept(t: Thing, scene: Thing, at: { x: number; y: number }): { x: number; y: number } {
		const { columns, rows } = mapSize(scene);
		const size = this.span(t);
		return {
			x: keepOn(Math.trunc(at.x) || 0, size, columns),
			y: keepOn(Math.trunc(at.y) || 0, size, rows)
		};
	}

	/** The square where it is drawn on its scene's map, the first being 0; none off a map. */
	square(of: Thing): { x: number; y: number } | undefined {
		const t = this.now(of);
		const scene = t.parent && this.things.get(t.parent);
		if (!scene || scene.kind !== 'scene' || t.x === undefined || t.y === undefined)
			return undefined;
		return this.kept(t, scene, { x: t.x, y: t.y });
	}

	/** Moves it along its map, as far as the map goes; gives where it stands now. */
	stand(of: Thing, along: 'x' | 'y', to: number): number {
		const t = this.edit(of);
		this.place(t, this.get(t.parent!), { ...this.square(t)!, [along]: Math.round(to) });
		return t[along]!;
	}

	/** Sees it on its map: its square, and whether it is marked. */
	onMap(v: Viewer, t: Thing): boolean {
		return !!this.square(t) && this.sees(v, t) && this.opens(v, this.get(this.now(t).parent!));
	}

	/**
	 * What is marked on each scene's map, by the scene, among the things that `may` allows. The
	 * last of those counts, so that no mark goes for someone when a thing they don't see gets one.
	 */
	marks(may: (t: Thing) => boolean): Map<string, Thing> {
		const last = new Map<string, Thing>();
		for (const t of this.things.values()) {
			if (!t.marked || !may(t)) continue;
			const top = last.get(t.parent!);
			if (Math.abs(t.marked) > Math.abs(top?.marked ?? 0)) last.set(t.parent!, t);
		}
		return new Map([...last].filter(([, t]) => t.marked! > 0));
	}

	/** Marks it, in place of those on its map that `over` allows; or takes its mark off. */
	mark(t: Thing, on: boolean, over: (t: Thing) => boolean = () => false): void {
		const beside = [...this.things.values()].filter(
			(x) => x.marked && x.parent === t.parent && x.id !== t.id
		);
		const now = Math.abs(t.marked ?? 0);
		const last = Math.max(0, now, ...beside.map((x) => Math.abs(x.marked!)));
		this.edit(t).marked = on ? last + 1 : -now;
		if (on) for (const x of beside) if (over(x)) delete this.edit(x).marked;
	}

	/** A token that not everyone sees takes no square here, or the gap it leaves would show it. */
	private freeCell(scene: Thing, moved: Thing): { x: number; y: number } {
		const { columns, rows } = mapSize(scene);
		const size = this.span(moved);
		const secret = moved.seen?.length === 0;
		const cells = (x: number, y: number, n: number) =>
			Array.from({ length: n * n }, (_, i) => `${x + (i % n)},${y + Math.floor(i / n)}`);
		const taken = new Set(
			this.children(scene.id).flatMap((t) =>
				t.x === undefined || (t.seen && !secret) ? [] : cells(t.x, t.y!, this.span(t))
			)
		);
		for (let y = 0; y <= rows - size; y++)
			for (let x = 0; x <= columns - size; x++)
				if (!cells(x, y, size).some((c) => taken.has(c))) return { x, y };
		return { x: 0, y: 0 };
	}

	/** Its own owner, or its nearest holder's. */
	ownerOf(t: Thing): string | undefined {
		return [this.now(t), ...this.holders(t)].find((x) => x.owner)?.owner;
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
	sees(v: Viewer, of: Thing): boolean {
		const t = this.now(of);
		if (v.gm || !t.parent) return true;
		if (t.seen && !t.seen.includes(v.id)) return false;
		return t.owner === v.id || this.opens(v, this.get(t.parent));
	}

	openTo(of: Thing): Fixed<Who> {
		const t = this.now(of);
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

	/** May move the group to this scene. */
	leads(v: Viewer, t: Thing): boolean {
		if (t.kind !== 'scene' || !this.opens(v, t)) return false;
		return (
			v.gm ||
			[this.now(t), ...this.holders(t)].some((s) => s.lead === 'all' || s.lead?.includes(v.id))
		);
	}

	/** The scene the group came to last. */
	private latest(may: (t: Thing) => boolean): Thing | undefined {
		let at: Thing | undefined;
		for (const t of this.things.values())
			if (t.visited && t.visited > (at?.visited ?? 0) && may(t)) at = t;
		return at;
	}

	/**
	 * Where the group is as far as all these people know: the last scene it came to that they may
	 * open. Had they no mark while it is elsewhere, that would tell of a place they don't know.
	 */
	group(...who: Viewer[]): Thing | undefined {
		return this.latest((t) => who.every((v) => this.opens(v, t)));
	}

	/**
	 * Moves the group to this scene. When it was `secret` where it has been since it was last here,
	 * that is forgotten instead: a visit counted anew would tell whoever takes the last one back.
	 */
	visit(t: Thing, secret: (t: Thing) => boolean = () => false): void {
		const since = [...this.things.values()].filter((x) => (x.visited ?? 0) > (t.visited ?? 0));
		if (t.visited && since.every(secret)) {
			for (const x of since) delete this.edit(x).visited;
			return;
		}
		const last = this.latest(() => true);
		if (last?.id !== t.id) this.edit(t).visited = (last?.visited ?? 0) + 1;
	}

	/** Something inside that this person sees but may not open: owning it would open it. */
	closedInside(v: Viewer, t: Thing): Thing | undefined {
		return this.inside(t).find((x) => this.sees(v, x) && !this.opens(v, x));
	}

	/** May press a Move: its owner, or anyone when it lies in the room, a scene or a loose thing. */
	uses(v: Viewer, t: Thing): boolean {
		return t.kind === 'move' && (this.edits(v, t) || (this.free(t) && this.sees(v, t)));
	}
}
