import type { Field, Kind } from './doc';

// Pixels on the sheet, which runs on in every direction from 0,0 at its middle. Positions
// snap to SNAP so edges line up without a column grid.
export const SNAP = 8;
export const GAP = 16;
/** 3×3 of the sheet's 16px dots. */
export const MIN = { w: 48, h: 48 };

/** How far the sheet runs each way. */
export const EDGE = 4000;

/** `z` is its layer: a higher box lies over a lower, and of two on one layer the later. */
export type Box = { x: number; y: number; w: number; h: number; z?: number };

const sizes: Record<Kind, Pick<Box, 'w' | 'h'>> = {
	number: { w: 160, h: 88 },
	resource: { w: 240, h: 88 },
	track: { w: 240, h: 88 },
	formula: { w: 160, h: 88 },
	button: { w: 160, h: 88 },
	text: { w: 480, h: 160 },
	choice: { w: 240, h: 88 },
	tags: { w: 480, h: 104 },
	entries: { w: 480, h: 240 },
	table: { w: 560, h: 240 },
	image: { w: 240, h: 240 },
	map: { w: 560, h: 320 },
	board: { w: 560, h: 400 }
};
export const defaultSize = (kind: Kind) => sizes[kind];

const snap = (n: number) => Math.round(n / SNAP) * SNAP;

export const clamp = (b: Box): Box => ({
	x: snap(b.x),
	y: snap(b.y),
	w: Math.max(MIN.w, snap(b.w)),
	h: Math.max(MIN.h, snap(b.h)),
	...(b.z !== undefined && { z: b.z })
});

/** `clamp`, and on the sheet whole, for a box from anyone's hand. */
export function onSheet(b: Box): Box {
	const c = clamp({ ...b, w: Math.min(b.w, EDGE), h: Math.min(b.h, EDGE) });
	const inside = (at: number, size: number) => Math.min(EDGE - size, Math.max(-EDGE, at));
	return { ...c, x: inside(c.x, c.w), y: inside(c.y, c.h) };
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** A box with one corner dragged: the corner across from it stays. */
export function sized(b: Box, corner: Corner, dx: number, dy: number): Box {
	const [up, left] = [corner[0] === 'n', corner[1] === 'w'];
	const { w, h } = clamp({ ...b, w: b.w + (left ? -dx : dx), h: b.h + (up ? -dy : dy) });
	return { ...b, x: left ? b.x + b.w - w : b.x, y: up ? b.y + b.h - h : b.y, w, h };
}

/** As wide as three numbers side by side. */
const WIDE = 512;

/** Boxes for fields that have none yet: left to right, then down, with an even right edge. */
export function flow(fields: { id: string; kind: Kind }[]): Record<string, Box> {
	const out: Record<string, Box> = {};
	let row: Box[] = [];
	let [x, y] = [0, 0];
	const end = () => {
		const last = row.at(-1);
		if (last && x - GAP > WIDE - 2 * GAP - 1) last.w = WIDE - last.x;
		y += Math.max(0, ...row.map((b) => b.h + GAP));
		row = [];
		x = 0;
	};
	for (const f of fields) {
		const size = defaultSize(f.kind);
		if (x + size.w > WIDE) end();
		row.push((out[f.id] = { x, y, ...size }));
		x += size.w + GAP;
	}
	end();
	return out;
}

/** The smallest box around all of them; empty at 0,0 when there are none. */
export function bounds(boxes: Box[]): Box {
	if (!boxes.length) return { x: 0, y: 0, w: 0, h: 0 };
	const x = Math.min(...boxes.map((b) => b.x));
	const y = Math.min(...boxes.map((b) => b.y));
	return {
		x,
		y,
		w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
		h: Math.max(...boxes.map((b) => b.y + b.h)) - y
	};
}

export const hits = (a: Box, b: Box) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Bottom to top. */
export const byLayer = <T extends { box: Box }>(items: T[]) =>
	[...items].sort((a, b) => (a.box.z ?? 0) - (b.box.z ?? 0));

export type Layer = 'front' | 'forward' | 'backward' | 'back';

/**
 * `fields` with the fields `ids` moved through the stack, a later field lying over an
 * earlier, or `fields` itself when nothing they overlap is in the way. A step passes the
 * nearest field over one of them that it overlaps, taking along those of them it lies
 * over, in their order; front and back step until nothing is left to pass.
 */
export function restack<T extends { id: string; tab: string; box: Box }>(
	fields: T[],
	ids: string[],
	to: Layer
): T[] {
	const up = to === 'front' || to === 'forward';
	const moving = (f: T) => ids.includes(f.id);
	const order = up ? fields : [...fields].reverse();
	const i = order.findIndex(
		(o, j) =>
			!moving(o) &&
			order.slice(0, j).some((f) => moving(f) && f.tab === o.tab && hits(f.box, o.box))
	);
	if (i < 0) return fields;
	// None of these overlaps a field between it and the one passed, which would be nearer.
	const passing = order.slice(0, i).filter(moving);
	const out = order.filter((f) => !passing.includes(f));
	out.splice(out.indexOf(order[i]) + 1, 0, ...passing);
	if (!up) out.reverse();
	return to === 'front' || to === 'back' ? restack(out, ids, to) : out;
}

/** The layers to change so that the items `ids` go through the stack as `restack` has it. */
export function relayer<T extends { id: string; tab: string; box: Box }>(
	items: T[],
	ids: string[],
	to: Layer
): Record<string, number> {
	const now = byLayer(items);
	const next = restack(now, ids, to);
	if (next === now) return {};
	return Object.fromEntries(
		next.flatMap((f, z) => ((f.box.z ?? 0) === z ? [] : [[f.id, z] as const]))
	);
}

/** Top to bottom, then left to right: the order fields and card columns stack in when narrow. */
export const readingOrder = <T extends { box: Box }>(items: T[]) =>
	[...items].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);

/**
 * Each field's top once every box has grown to `heights`. A field keeps its x and its gap
 * to each field above it that it overlaps sideways, so a box that grows pushes down only
 * what sits under it, not the whole sheet. A card's columns settle the same way.
 */
export function settle<T extends { id: string; box: Box }>(
	fields: T[],
	heights: Record<string, number>
) {
	const tops: Record<string, number> = {};
	// Reading order places everything above a field before the field itself.
	for (const f of readingOrder(fields)) {
		const above = fields.filter(
			(g) =>
				g.box.y + g.box.h <= f.box.y && g.box.x < f.box.x + f.box.w && f.box.x < g.box.x + g.box.w
		);
		tops[f.id] = Math.max(
			f.box.y,
			...above.map((g) => tops[g.id] + heights[g.id] + f.box.y - (g.box.y + g.box.h))
		);
	}
	return tops;
}
