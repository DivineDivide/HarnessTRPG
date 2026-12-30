// What the parts of a table share. A cell and a column are each like a field of their kind, so
// they are drawn and typed into by the same parts: `through` sends those parts' messages as the
// table's own.
import { blank } from 'engine/doc';
import type { FieldKind } from '../../../worker/fields';
import type {
	ClientMessage,
	ViewColumn,
	ViewField,
	ViewRow,
	ViewThing
} from '../../../worker/protocol';
import type { Game } from '../../game.svelte';

export type Told = Extract<ClientMessage, { field: string }>;

/** The game, but what is sent of a field goes as `turn` has it. */
const through = (game: Game, turn: (m: Told) => ClientMessage): Game =>
	new Proxy(game, {
		get(own, key) {
			if (key === 'send') return (m: Told) => own.send(turn(m));
			const v = Reflect.get(own, key, own) as unknown;
			return typeof v === 'function' ? v.bind(own) : v;
		}
	});

export const columnsOf = (f: ViewField) => (f.columns ?? []) as readonly ViewColumn[];
export const rowsOf = (f: ViewField) =>
	(Array.isArray(f.value) ? f.value : []) as readonly ViewRow[];

/** The column its rows are known by, as the room picks it. */
export function nameOf(columns: readonly ViewColumn[]): ViewColumn | undefined {
	const named = columns.filter((c) => c.kind !== 'button');
	return named.find((c) => c.name.trim().toLowerCase() === 'name') ?? named[0];
}

export function rowName(columns: readonly ViewColumn[], row: ViewRow): string {
	const v = row.cells[nameOf(columns)?.id ?? ''];
	return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
}

export interface Place {
	game: Game;
	thing: ViewThing;
	field: ViewField;
}

export function cellGame({ game, thing, field }: Place, row: string, column: string): Game {
	const at = { id: thing.id, field: field.id, row, column };
	return through(game, (m) => {
		if (m.t === 'field') return { t: 'cell', ...at, text: m.text };
		if (m.t === 'tick') return { t: 'tickCell', ...at, box: m.box, on: m.on };
		if (m.t === 'tag') return { t: 'tagCell', ...at, text: m.text };
		if (m.t === 'untag') return { t: 'untagCell', ...at, tag: m.tag };
		return m;
	});
}

export function columnGame({ game, thing, field }: Place, column: string): Game {
	const at = { id: thing.id, field: field.id, column };
	return through(game, (m) => {
		if (m.t === 'renameField') return { t: 'renameColumn', ...at, text: m.text };
		if (m.t === 'choices') return { t: 'columnChoices', ...at, text: m.text };
		if (m.t === 'boxes') return { t: 'columnBoxes', ...at, text: m.text };
		if (m.t === 'formula') return { t: 'columnFormula', ...at, part: m.part, text: m.text };
		if (m.t === 'addRule' || m.t === 'removeRule' || m.t === 'ruleWhen' || m.t === 'ruleText')
			return { ...m, ...at };
		return m;
	});
}

/** A cell as the field its kind's parts draw. `column` keeps its name from being a built-in one. */
export const cellField = (c: ViewColumn, row: ViewRow, name: string): ViewField =>
	({
		id: c.id,
		column: true,
		label: name,
		kind: c.kind as FieldKind,
		value: row.cells[c.id] ?? blank(c.kind),
		options: c.choices,
		why: row.why?.[c.id]
	}) as ViewField;

/** A column as the field its settings are of. */
export const columnField = (c: ViewColumn, rows: readonly ViewRow[]): ViewField =>
	({
		...c,
		column: true,
		label: c.name,
		value: (rows.length && rows.at(-1)!.cells[c.id]) || blank(c.kind)
	}) as unknown as ViewField;

/** The least a column of each kind is readable at, in px. */
const LEAST: Partial<Record<ViewColumn['kind'], number>> = {
	text: 110,
	number: 58,
	resource: 130,
	track: 104,
	formula: 64,
	button: 64
};
export const leastOf = (c: ViewColumn) =>
	Math.max(LEAST[c.kind] ?? 110, Math.min(110, c.name.length * 8 + 12));
