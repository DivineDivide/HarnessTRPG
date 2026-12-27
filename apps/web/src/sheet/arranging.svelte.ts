import { bindAction, clicked, mates, toggleBind, toggled } from 'engine/bind';
import { keep, kept } from 'engine/clip';
import type { Kind } from 'engine/doc';
import {
	clamp,
	defaultSize,
	hits,
	relayer,
	sized,
	SNAP,
	type Box,
	type Corner,
	type Layer
} from 'engine/layout';
import type { Attachment } from 'svelte/attachments';
import { blankOf, engineKind, type FieldKind, type Fixed } from '../../worker/fields';
import type { ViewThing } from '../../worker/protocol';
import { phrases, say } from '../../worker/say';
import type { Put } from '../../worker/topics/layout';
import { newColumn, READY } from '../../worker/kinds/table';
import { newId } from '../../worker/tree';
import type { ReadyTable } from './kinds';
import type { Game } from '../game.svelte';
import { written } from '../shortcuts.svelte';
import { t } from '../text';
import { copyFields, pasteFields } from './copy';
import type { Item } from './items';

type Rect = Pick<Box, 'x' | 'y' | 'w' | 'h'>;
type Rects = Record<string, Rect>;
interface At {
	x: number;
	y: number;
}

/** A new field's name, until its maker types one. */
const NEW: Record<FieldKind, string> = phrases({
	number: 'New number',
	resource: 'New points',
	track: 'New boxes',
	text: 'New text',
	choice: 'New choice',
	tags: 'New tags',
	image: 'New picture',
	formula: 'New formula',
	table: 'New table',
	tree: 'New tree',
	clock: 'New clock'
});
/** Held things open on the sheet as big as the fields they are like. */
const LIKE: Partial<Record<ViewThing['kind'], Kind>> = { note: 'text', backpack: 'entries' };

const BUTTON = { w: 160, h: 48 };

export const sizeFor = (kind: FieldKind | ViewThing['kind']) =>
	kind === 'move'
		? BUTTON
		: defaultSize(
				LIKE[kind as ViewThing['kind']] ?? (kind in NEW ? engineKind(kind as FieldKind) : 'button')
			);

/**
 * One person's hands on a sheet. What they drag is theirs until they let go, whatever others
 * change meanwhile; then it goes to the room as one message, and stays put until the answer.
 */
export class Arranging {
	/** What is selected, the last one being the one named in the tools. */
	private picked = $state.raw<string[]>([]);
	private drag = $state.raw<Rects>({});
	/** What is sent and not answered yet, so that a next step starts from there. */
	private soon = $state.raw<Record<string, Partial<Box>>>({});
	/** Drawn over empty sheet, to select what it touches. */
	net = $state.raw<Rect | null>(null);
	/** What is on its way here from the Add list. */
	ghost = $state.raw<{ name: string; box: Rect } | null>(null);
	/** A field just made, whose name is ready to type. */
	naming = $state('');
	/** Where on the sheet a point of the screen is, or null outside it; set by the stage. */
	toSheet: (x: number, y: number) => At | null = () => null;
	middle: () => At = () => ({ x: 0, y: 0 });

	/** Made while its component is; `items` are those on the tab in view. */
	constructor(
		private readonly of: () => { game: Game; sheet: ViewThing; tab: string; items: Item[] }
	) {
		$effect(() => {
			if (!of().game.conn.unsent) this.soon = {};
		});
	}

	chosen = $derived.by(() => {
		const here = new Set(this.of().items.map((i) => i.id));
		return this.picked.filter((id) => here.has(id));
	});
	group = $derived.by(() => this.of().items.filter((i) => this.chosen.includes(i.id)));
	binding = $derived.by(() => bindAction(this.of().items, this.chosen));

	private send(at: Put[]): void {
		const { game, sheet } = this.of();
		if (at.length) game.send({ t: 'place', id: sheet.id, at });
	}

	private boxNow = (i: Item): Fixed<Box> => ({ ...i.box, ...this.soon[i.id] });
	boxOf = (i: Item): Fixed<Box> => ({ ...this.boxNow(i), ...this.drag[i.id] });

	choose(ids: string[]): void {
		this.picked = ids;
	}

	/** A press on a box: Shift adds it or takes it away, and else it is selected with its mates. */
	press(id: string, shift: boolean): void {
		const { items } = this.of();
		if (shift) this.picked = toggled(items, this.chosen, id);
		else if (!this.chosen.includes(id)) this.picked = mates(items, id);
	}

	/** A press that let go without a drag, on what was selected before it. */
	narrow(id: string): void {
		this.picked = clicked(this.of().items, this.chosen, id);
	}

	/** Selects what the net touches, with its mates, beside what was selected before. */
	catch(net: Rect, before: string[]): void {
		this.net = net;
		const { items } = this.of();
		const caught = items.filter((i) => hits(net, i.box)).flatMap((i) => mates(items, i.id));
		this.picked = [...new Set([...before, ...caught])];
	}

	/** Where the selected boxes are as a gesture starts. */
	hold(): Rects {
		return Object.fromEntries(this.group.map((i) => [i.id, this.boxNow(i)]));
	}

	/** All of them moved as far as `lead` is, which snaps; the rest keep their places by it. */
	move(from: Rects, lead: string, dx: number, dy: number): void {
		const a = from[lead];
		const b = clamp({ ...a, x: a.x + dx, y: a.y + dy });
		this.each(from, (r) => ({ ...r, x: r.x + b.x - a.x, y: r.y + b.y - a.y }));
	}

	size(from: Rects, corner: Corner, dx: number, dy: number): void {
		this.each(from, (r) => sized(r, corner, dx, dy));
	}

	private each(from: Rects, change: (r: Rect) => Rect): void {
		this.drag = Object.fromEntries(Object.entries(from).map(([id, r]) => [id, change(r)]));
	}

	/** An arrow held down: it moves on with each repeat, and lands when the key is let go. */
	nudge(dx: number, dy: number, size: boolean): void {
		const from = Object.fromEntries(this.group.map((i) => [i.id, this.boxOf(i)]));
		const step = (r: Rect) =>
			size
				? sized(r, 'se', dx * SNAP, dy * SNAP)
				: { ...r, x: r.x + dx * SNAP, y: r.y + dy * SNAP };
		this.each(from, step);
	}

	/** Lets go: what moved is sent as one change. */
	land(): void {
		const { items } = this.of();
		const at: Put[] = [];
		for (const i of items) {
			const to = this.drag[i.id];
			if (!to) continue;
			const was = this.boxNow(i);
			const sides = (['x', 'y', 'w', 'h'] as const).filter((k) => to[k] !== was[k]);
			if (sides.length)
				at.push({ id: i.id, box: Object.fromEntries(sides.map((k) => [k, to[k]])) });
		}
		if (at.length) this.soon = { ...this.soon, ...this.drag };
		this.drag = {};
		this.send(at);
	}

	/** Lets go of a gesture that came to nothing. */
	cancel(): void {
		this.drag = {};
		this.net = this.ghost = null;
	}

	remove(): void {
		const { game, sheet } = this.of();
		if (this.chosen.length) game.send({ t: 'clear', id: sheet.id, ids: this.chosen });
		this.picked = [];
	}

	bind(): void {
		const all = this.of().items.map(({ id, tab, bind }) => ({ id, tab, bind }));
		const was = new Map(all.map((i) => [i.id, i.bind]));
		toggleBind(all, this.chosen);
		const now = all.filter((i) => i.bind !== was.get(i.id));
		this.send(now.map((i) => ({ id: i.id, bind: i.bind ?? null })));
	}

	layer(to: Layer): void {
		const items = this.of().items.map((i) => ({ id: i.id, tab: i.tab, box: this.boxNow(i) }));
		const moved = Object.entries(relayer(items, this.chosen, to));
		const soon = moved.map(([id, z]) => [id, { ...this.soon[id], z }]);
		this.soon = { ...this.soon, ...Object.fromEntries(soon) };
		this.send(moved.map(([id, z]) => ({ id, box: { z } })));
	}

	/** Hides the names of the selected fields, or shows them once all are hidden. */
	names(): void {
		const fields = this.group.filter((i) => i.field);
		const hideLabel = !fields.every((i) => i.field!.hideLabel);
		this.send(fields.map(({ id }) => ({ id, hideLabel })));
	}

	/** The layer over all that is here. */
	private get top(): number {
		return Math.max(-1, ...this.of().items.map((i) => i.box.z ?? 0)) + 1;
	}

	/** A box of this size held by its top left corner, or in the middle of what is in view. */
	boxAt(size: { w: number; h: number }, at?: At): Rect {
		const { x, y } = at ?? this.middle();
		const from = at ? { x: x - 16, y: y - 12 } : { x: x - size.w / 2, y: y - size.h / 2 };
		return clamp({ ...from, ...size });
	}

	/** Adds a field of this kind, or a table made ready. */
	add(kind: FieldKind, at?: At, ready?: ReadyTable): void {
		const { game, sheet, tab } = this.of();
		const id = newId();
		const box = { ...this.boxAt(sizeFor(kind), at), z: this.top };
		const columns = ready
			? READY[ready]().map((c) => ({ ...c, name: t(c.name) }))
			: [newColumn(t('Name'), 'text')];
		const field = { id, label: t(ready ?? NEW[kind]), kind, value: blankOf(kind), tab, box };
		const fields = [{ ...field, ...(kind === 'table' && { columns }) }];
		game.send({ t: 'addFields', id: sheet.id, fields });
		this.picked = [id];
		this.naming = id;
	}

	/** Puts what has no place yet on the sheet. */
	put(id: string, kind: FieldKind | ViewThing['kind'], at?: At): void {
		const box = { ...this.boxAt(sizeFor(kind), at), z: this.top };
		this.send([{ id, tab: this.of().tab, box }]);
		this.picked = [id];
	}

	copy(): void {
		const { game, sheet } = this.of();
		const fields = this.group.filter((i) => i.field);
		if (!fields.length)
			return game.tell(
				say('Only fields are copied. What a sheet holds is moved or copied itself.')
			);
		keep(
			copyFields(
				sheet,
				fields.map((i) => i.id),
				game.things.values()
			)
		);
		const what = fields.length === 1 ? fields[0].name : say('{n} fields', { n: fields.length });
		game.tell(
			say('Copied {what}. {keys} pastes on any sheet being arranged, in any room.', {
				what,
				keys: written('mod+v')
			})
		);
	}

	paste(): void {
		const { game, sheet, tab } = this.of();
		const clip = kept();
		if (!clip) return game.tell(say('Nothing is copied yet.'));
		const { top } = this;
		const fields = pasteFields(clip, sheet, tab, game.things.values()).map((f) => ({
			...f,
			box: { ...f.box!, z: top + (f.box!.z ?? 0) }
		}));
		game.send({ t: 'addFields', id: sheet.id, fields });
		this.picked = fields.map((f) => f.id);
	}

	/** Puts the name of a field just made under the typing hand. */
	readonly nameable: Attachment<HTMLInputElement> = (el) => {
		if (!this.naming || this.naming !== this.chosen.at(-1)) return;
		this.naming = '';
		el.focus();
		el.select();
	};
}
