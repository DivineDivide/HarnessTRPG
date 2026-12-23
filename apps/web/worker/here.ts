// Who has what open, and the field each person is in. A page says so for itself, and its
// socket keeps it, so it outlives a sleep and is never stored.
import { shownTo } from './formulas';
import type { Table } from './table';
import type { Viewer } from './tree';

const OPEN_MOST = 40;

/** What one page shows. */
export interface Seat {
	open: string[];
	field?: { id: string; field: string };
}

/** Someone else, as far as this reader may know. */
export interface Here extends Seat {
	person: string;
}

const isId = (v: unknown): v is string => typeof v === 'string' && !!v && v.length <= 32;

/** What a page says it shows, cut to size, or undefined for anything else. */
export function seatIn(m: unknown): Seat | undefined {
	const { open, field } = (m ?? {}) as Partial<Seat>;
	if (!Array.isArray(open)) return undefined;
	const seat: Seat = { open: [...new Set(open.filter(isId))].slice(0, OPEN_MOST) };
	if (isId(field?.id) && isId(field.field)) seat.field = { id: field.id, field: field.field };
	return seat;
}

/**
 * The others here with what this reader may see of them, and which of the reader's own windows
 * may show their pointer. Pointers go from page to page, past the room, so one is let out only
 * where everybody here may look: nobody then hears of a window they can't see.
 */
export function hereFor(
	table: Table,
	v: Viewer,
	seats: [person: string, Seat][]
): { here: Here[]; point: string[] } {
	const { tree } = table;
	const others = new Map<string, Here>();
	for (const [person, seat] of seats) {
		if (person === v.id) continue;
		const known = others.get(person);
		const open = seat.open.filter((id) => {
			const t = tree.find(id);
			// Who has gone into a scene is news of where the group is.
			const may = t && (t.kind === 'scene' ? tree.opens(v, t) : tree.sees(v, t));
			return may && !known?.open.includes(id);
		});
		const on = seat.field && tree.find(seat.field.id);
		const f = on?.fields.find((x) => x.id === seat.field!.field);
		const field = on && shownTo(table, on, f)(v) ? seat.field : known?.field;
		others.set(person, {
			person,
			open: [...(known?.open ?? []), ...open],
			...(field && { field })
		});
	}
	const everyone = [...others.keys()].map((p) => table.viewer(p));
	const mine = new Set(seats.flatMap(([person, seat]) => (person === v.id ? seat.open : [])));
	const point = [...mine].filter((id) => {
		const t = tree.find(id);
		return t && everyone.length && everyone.every((r) => tree.opens(r, t));
	});
	return { here: [...others.values()], point };
}
