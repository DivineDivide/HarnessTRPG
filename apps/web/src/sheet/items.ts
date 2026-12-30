import { bounds } from 'engine/layout';
import type { Box } from 'engine/layout';
import type { Fixed } from '../../worker/fields';
import type { ViewField, ViewThing } from '../../worker/protocol';
import { arranged, spotOn, type Spot } from '../../worker/spots';
import { fieldLabel } from '../text';

/** One thing that stands on a sheet: a field of it, or something it holds. */
export interface Item extends Fixed<Spot> {
	id: string;
	/** What the page calls it. */
	name: string;
	field?: ViewField;
	thing?: ViewThing;
}

export interface Items {
	placed: Item[];
	/** What has no place on the sheet. */
	fields: ViewField[];
	things: ViewThing[];
}

export function itemsOf(sheet: ViewThing, holds: ViewThing[]): Items {
	const out: Items = { placed: [], fields: [], things: [] };
	for (const field of sheet.fields) {
		const spot = spotOn(sheet, field);
		if (spot) out.placed.push({ ...spot, id: field.id, name: fieldLabel(field), field });
		else out.fields.push(field);
	}
	for (const thing of holds) {
		const spot = spotOn(sheet, thing.spot);
		if (spot) out.placed.push({ ...spot, id: thing.id, name: thing.name, thing });
		else out.things.push(thing);
	}
	return out;
}

export const MARGIN = 16;
/** No window needs more than this for its sheet: from here on it shows it whole or pans. */
const PLENTY = 480;
/** The least a sheet is shrunk to fit before it is a column instead. */
const SHRUNK = 0.8;

/** Whether a sheet is shown as one column in a window this wide. */
export const tooNarrow = (boxes: Fixed<Box>[], width: number): boolean =>
	width < PLENTY && width - 2 * MARGIN < bounds([...boxes]).w * SHRUNK;

/** Above and below a sheet: its window's title, and its tabs. */
const TITLE = 38;
const TABS = 36;

/** The size its window opens at, to show its first tab whole. */
export function sheetSize(thing: ViewThing, holds: ViewThing[]): [number, number] | undefined {
	if (!arranged(thing)) return undefined;
	const { placed, fields, things } = itemsOf(thing, holds);
	const first = placed.filter((i) => i.tab === thing.tabs![0].id);
	const { w, h } = bounds(first.map((i) => i.box));
	const rest = fields.length + things.length ? 120 : 0;
	const tabs = thing.tabs!.length > 1 ? TABS : 0;
	return [
		Math.min(900, Math.max(320, w + 2 * MARGIN + 2)),
		Math.min(720, Math.max(240, h + 2 * MARGIN + 2 + TITLE + tabs + rest))
	];
}
