// A board field: the room's characters, and the rows of a table it may also draw on, as
// tokens on a grid of squares. Each stands at the square its own two numbers name — a
// character's two number fields, a row's two cells — so the board keeps no position of its
// own. It names them by label, resolved with `same`, so one board finds them on characters
// from any template and the same two names pick the table's columns. A coordinate under 1
// is off the board, which is what leaves a new character unplaced: `blank` makes a number
// field 0 until somebody puts it somewhere. A token covers one square unless the board also
// names a size field, which is how an enlarged creature comes to stand 2x2.

import { cellOf, shown, valueOf, type Character, type Doc, type Field, type Row } from './doc';
import { same } from './formula';
import { nameIn } from './map';
import { sourceOf, type Source } from './source';

/** A square's side, in px, for a board that names none. */
export const SQUARE = 48;

/** Where a token's two numbers live, so a move writes them back where it found them. */
export type Place =
	| { character: string; across: string; down: string }
	| { character: string; field: string; row: string; across: string; down: string };

/** `span` is how many squares across it stands: 1 unless its board's size field says more. */
export type Token = { id: string; name: string; icon?: string; span: number; place: Place };
export type Spot = Token & { x: number; y: number };
/** What a board draws: its tokens, and what it would draw but which stands nowhere. */
export type Board = { spots: Spot[]; loose: Token[] };

export const squareOf = (f: Pick<Field, 'square'>) =>
	f.square && f.square > 0 ? f.square : SQUARE;

const fieldOf = (c: Character, kind: 'number' | 'image', name: string | undefined) => {
	const f = name === undefined ? undefined : c.fields.find((x) => same(x.label, name));
	return f?.kind === kind ? f : undefined;
};

const columnOf = (src: Source, kind: 'number' | 'image', name: string | undefined) => {
	const c = name === undefined ? undefined : src.columns.find((x) => same(x.name, name));
	return c?.kind === kind ? c : undefined;
};

/** A coordinate as a board reads it: a number from 1, else null for off the board. */
const square = (v: unknown): number | null =>
	typeof v === 'number' && Number.isFinite(v) && v >= 1 ? v : null;

/** A size as a board reads it: squares across, and one square for anything under two. */
const span = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 1 ? v : 1);

const SPAN_MOST = 8;

/** A size on a scene's map, where a token fills whole squares. */
export const across = (v: unknown): number => Math.min(SPAN_MOST, Math.round(span(v)));

/** Where along `count` squares, the first being 0, a token `size` across stays whole. */
export const keepOn = (n: number, size: number, count: number): number =>
	Math.max(0, Math.min(count - size, n));

const picture = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/**
 * Every token this board draws, at the square it stands on. A character without both
 * number fields is not on this board at all; one that carries them and stands nowhere is
 * loose, for the tray. A hidden character is drawn for a GM alone, as `shown` has it
 * everywhere. A table's rows are drawn for everyone, as a GM table's rows already reach
 * every sheet, but one still unplaced from a hidden character's table is left out of a
 * player's tray, so a mob that has not appeared is not read there by name.
 */
export function spotsOf(
	doc: Doc,
	f: Pick<Field, 'across' | 'down' | 'span' | 'icon' | 'from'>,
	gm: boolean
): Board {
	const spots: Spot[] = [];
	const loose: Token[] = [];
	if (!f.across || !f.down) return { spots, loose };
	const add = (t: Token, x: number | null, y: number | null) => {
		if (x === null || y === null) loose.push(t);
		else spots.push({ ...t, x, y });
	};

	for (const c of shown(doc.characters, gm)) {
		const a = fieldOf(c, 'number', f.across);
		const d = fieldOf(c, 'number', f.down);
		if (!a || !d) continue;
		const i = fieldOf(c, 'image', f.icon);
		const s = fieldOf(c, 'number', f.span);
		add(
			{
				id: c.id,
				name: c.name,
				icon: i && picture(valueOf(c, i)),
				span: s ? span(valueOf(c, s)) : 1,
				place: { character: c.id, across: a.id, down: d.id }
			},
			square(valueOf(c, a)),
			square(valueOf(c, d))
		);
	}

	const src = sourceOf(doc, f.from);
	const a = src && columnOf(src, 'number', f.across);
	const d = src && columnOf(src, 'number', f.down);
	if (src && a && d) {
		const [character, field] = src.id.split('!');
		const i = columnOf(src, 'image', f.icon);
		const s = columnOf(src, 'number', f.span);
		// A row waiting to appear is as secret as the character whose table holds it: once it
		// stands on the board everyone sees it, but what is still unplaced is the GM's to read.
		const secret = !gm && !!doc.characters.find((c) => c.id === character)?.hidden;
		for (const r of src.rows) {
			const x = square(cellOf(r, a));
			const y = square(cellOf(r, d));
			if (secret && (x === null || y === null)) continue;
			add(
				{
					id: r.id,
					name: nameIn(src, r),
					icon: i && picture(cellOf(r, i)),
					span: s ? span(cellOf(r, s)) : 1,
					place: { character, field, row: r.id, across: a.id, down: d.id }
				},
				x,
				y
			);
		}
	}
	return { spots, loose };
}

/** Stands a token on a square, writing the two numbers where that token keeps them. */
export function put(doc: Doc, p: Place, x: number, y: number) {
	const c = doc.characters.find((ch) => ch.id === p.character);
	if (!c) return;
	if (!('field' in p)) {
		c.values[p.across] = x;
		c.values[p.down] = y;
		return;
	}
	const rows = c.values[p.field];
	const row = Array.isArray(rows) ? (rows as Row[]).find((r) => r.id === p.row) : undefined;
	if (!row) return;
	row.cells[p.across] = x;
	row.cells[p.down] = y;
}

/** Every field and column of `kind` in the room, by the name a board would call it. */
const named = (doc: Doc, kind: 'number' | 'image'): string[] =>
	[
		...new Set(
			doc.characters.flatMap((c) => [
				...c.fields.filter((f) => f.kind === kind).map((f) => f.label),
				...c.fields.flatMap((f) =>
					(f.columns ?? []).filter((x) => x.kind === kind).map((x) => x.name)
				)
			])
		)
	]
		.filter(Boolean)
		.sort((a, b) => a.localeCompare(b));

/** The names a board's Across, Down and Size may be set to. */
export const coords = (doc: Doc) => named(doc, 'number');
/** The names a board's Icon may be set to. */
export const icons = (doc: Doc) => named(doc, 'image');
