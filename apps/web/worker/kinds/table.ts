import {
	blank,
	cellOf,
	fits,
	tagsIn,
	type Cell,
	type Column,
	type Row,
	type Rule
} from 'engine/doc';
import { refText } from 'engine/formula';
import type { KindRules } from '.';
import type { Field, FieldKind, Fixed, Values } from '../fields';
import { cleanText, LIMITS } from '../limits';
import { phrases, say, type Said } from '../say';
import { newId } from '../tree';
import { untyped } from './untyped';

/** The kinds a column can be given, in the order they are offered. */
export const COLUMN_KINDS = [
	'text',
	'number',
	'resource',
	'track',
	'choice',
	'tags',
	'image',
	'formula',
	'button'
] as const satisfies readonly Column['kind'][];
export type ColumnKind = (typeof COLUMN_KINDS)[number];

export const MOST_ROWS = 1000;
export const MOST_COLUMNS = 30;
/** Rules on one field or column, and lines in one of them. */
export const MOST_RULES = 20;
export const MOST_LINES = 20;

export const newColumn = (name: string, kind: ColumnKind): Column => ({
	id: newId(),
	name,
	kind,
	...(kind === 'resource' && { bar: true })
});

/**
 * Tables ready to use, by the name they are picked by. `turn` is the room's clock, if it has one,
 * and `sign` puts the name of whoever picks it to its rules.
 */
export const READY = {
	Statuses(turn?: string, sign: (text: string) => string = (text) => text): Column[] {
		const left = newColumn(phrases('Left'), 'number');
		const at = refText(left.id);
		if (turn)
			left.rules = [
				{ id: newId(), when: { tick: turn }, if: sign(`${at} > 0`), then: [sign(`${at} -= 1`)] }
			];
		return [newColumn(phrases('Name'), 'text'), newColumn(phrases('Stacks'), 'number'), left];
	}
};

/** What is wrong with rules that someone wrote by hand; their shape is the engine's to check. */
export function wrongRules(rules: unknown): Said | undefined {
	if (!Array.isArray(rules)) return undefined;
	const long = (r: Rule) => [r?.if, ...(Array.isArray(r?.then) ? r.then : [])].some(tooLong);
	if (rules.length > MOST_RULES)
		return say('has more than {n} rules in one place', { n: MOST_RULES });
	return rules.some((r: Rule) => r?.then?.length > MOST_LINES || long(r))
		? say('has a rule that is too long')
		: undefined;
}
const tooLong = (part: unknown) => typeof part === 'string' && part.length > LIMITS.text;

/** What a cell holds that fits its column; what is left over from another kind is none. */
export function held(r: Fixed<Row>, c: Fixed<Column>): Cell | undefined {
	const v = r.cells[c.id];
	const whole = c.kind === 'resource' || c.kind === 'track';
	return whole && !fits(c.kind, v) ? undefined : cellOf(r as Row, c as Column);
}

/** A cell as a field of its kind, so that a kind's rules serve both. */
export const asField = (r: Fixed<Row>, c: Fixed<Column>): Field => {
	const kind = c.kind as FieldKind;
	const value = (held(r, c) ?? blank(c.kind)) as Values[FieldKind];
	return { id: c.id, label: c.name, kind, value };
};

/** How many boxes a new row has in this column: as many as the last one. */
export const boxesIn = (c: Fixed<Column>, rows: readonly Fixed<Row>[]): number =>
	(((rows.length && held(rows.at(-1)!, c)) || blank('track')) as boolean[]).length;

/** A blank row's cells: boxes and a most need something there to press. */
export function blankCells(
	columns: readonly Fixed<Column>[],
	rows: readonly Fixed<Row>[] = []
): Row['cells'] {
	const whole = columns.filter((c) => c.kind === 'resource' || c.kind === 'track');
	return Object.fromEntries(
		whole.map((c) => [
			c.id,
			c.kind === 'track' ? Array(boxesIn(c, rows)).fill(false) : (blank(c.kind) as Cell)
		])
	);
}

/** What is wrong with a table that someone wrote by hand, said as "… {why}". */
export function wrongIn(columns: unknown, rows: readonly Row[]): Said | undefined {
	const id = (x: unknown) => typeof x === 'string' && /^[\w-]{1,64}$/.test(x);
	const own = (list: readonly { id: string }[]) =>
		list.every((x) => id(x?.id)) && new Set(list.map((x) => x.id)).size === list.length;
	const named = (c: Column) => typeof c.name === 'string' && c.name.length <= LIMITS.name;
	if (columns !== undefined) {
		if (!Array.isArray(columns) || columns.length > MOST_COLUMNS || !own(columns))
			return say('has malformed columns');
		if (!columns.every(named)) return say('has malformed columns');
		const wrong = columns.map((c: Column) => wrongRules(c.rules)).find(Boolean);
		if (wrong) return wrong;
	}
	if (rows.length > MOST_ROWS || !own(rows)) return say('has malformed rows');
	const cell = (v: unknown) =>
		(typeof v === 'string' && v.length <= LIMITS.text) ||
		(['number', 'resource', 'track', 'tags'] as const).some((k) => fits(k, v));
	const link = (r: Row) =>
		!r.link || [r.link.table, r.link.row].every((s) => typeof s === 'string' && s.length < 200);
	return rows.every((r) => link(r) && Object.values(r.cells).every(cell))
		? undefined
		: say('has malformed cells');
}

const COLUMN = [
	...['id', 'name', 'kind', 'choices', 'from', 'formula', 'bar', 'box', 'hideLabel', 'showIf'],
	...['rules', 'own']
] as (keyof Column)[];
export const drawn = (from: unknown) =>
	typeof from === 'string' && /^(\{[^{}]*\})?[\w-]+![\w-]+$/.test(from);

/** A table without what a page adds to show it: answers, and why something is as it is. */
export function onlyTable(columns: readonly Column[] = [], rows: readonly Row[]) {
	const answers = new Set(columns.filter((c) => c.kind === 'formula').map((c) => c.id));
	return {
		columns: columns.map((c) => {
			const keys = COLUMN.filter((k) => c[k] !== undefined && (k !== 'from' || drawn(c.from)));
			return Object.fromEntries(keys.map((k) => [k, c[k]])) as Column;
		}),
		value: rows.map(({ id, cells, link }): Row => ({
			id,
			cells: Object.fromEntries(Object.entries(cells).filter(([k]) => !answers.has(k))),
			...(link && { link: { table: link.table, row: link.row } })
		}))
	};
}

export const table: KindRules = {
	...untyped,
	/** A new one knows its rows by name, and what is typed for it are the first of them. */
	start(text) {
		const name = newColumn('Name', 'text');
		const names = tagsIn(cleanText(text).replaceAll('\n', ',')).slice(0, MOST_ROWS);
		const value = names.map((x) => ({ id: newId(), cells: { [name.id]: x } }));
		return { columns: [name], value };
	}
};
