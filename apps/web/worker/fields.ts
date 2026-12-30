// A field is the engine's, with its value inside it: `sheet.ts` hands a thing to the engine's
// formulas and rules without renaming anything.
import {
	blank,
	fits,
	type Field as EngineField,
	type Resource,
	type Row,
	type Tab
} from 'engine/doc';
import type { Box } from 'engine/layout';
import { plainName } from 'engine/markdown';
import { phrases } from './say';

export type { Box, Resource, Row, Tab };

export const FIELD_KINDS = [
	'number',
	'resource',
	'track',
	'text',
	'choice',
	'tags',
	'image',
	'formula',
	'table',
	'tree',
	'clock'
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** What each kind holds. A formula's value is what the room worked out for whoever reads it. */
export interface Values {
	number: number;
	resource: Resource;
	track: boolean[];
	text: string;
	choice: string;
	tags: string[];
	image: string;
	formula: string;
	table: Row[];
	/** The id of the row picked. */
	tree: string;
	clock: number;
}

/** The engine's settings a field may carry, which a saved file keeps. */
export const SETTINGS = [
	'formula',
	'columns',
	'from',
	'parents',
	'choices',
	'pages',
	'cards',
	'hideLabel',
	'bar',
	'bind',
	'showIf',
	'rules'
] as const;

export interface FieldData extends Omit<Pick<EngineField, (typeof SETTINGS)[number]>, 'bar'> {
	/** False hides a resource's bar, which it has until someone takes it away. */
	bar?: boolean;
	/** Its own among its thing's fields only, so a copied thing's formulas still find it. */
	id: string;
	label: string;
	kind: FieldKind;
	/** Its place once its sheet is arranged. */
	tab?: string;
	box?: Box;
	value: Values[FieldKind];
}

export type Fixed<T> = T extends (infer U)[]
	? readonly Fixed<U>[]
	: T extends object
		? { readonly [K in keyof T]: Fixed<T[K]> }
		: T;
export type Field = Fixed<FieldData>;

/** The engine keeps clocks apart from fields, as plain numbers, and a tree is its map. */
export const engineKind = (kind: FieldKind) =>
	kind === 'clock' ? 'number' : kind === 'tree' ? 'map' : kind;

export const holdsFit = (kind: FieldKind, v: unknown) => fits(engineKind(kind), v);

export const blankOf = <K extends FieldKind>(kind: K) =>
	(kind === 'clock' ? 1 : blank(engineKind(kind))) as Values[K];

/** Its value, or a blank one when what it holds is left over from another kind. */
export const valueOf = <K extends FieldKind>(f: { kind: K; value: unknown }): Values[K] =>
	(holdsFit(f.kind, f.value) ? f.value : blankOf(f.kind)) as Values[K];

/** What a field is called where nothing is bold or slanted: without the marks for it. */
export const labelOf = ({ label }: { label: string }): string =>
	(/[*_~`\\]/.test(label) && plainName(label)) || label;

/**
 * The fields the site gives a new thing, or finds by name. The data has their names as they stand
 * here, in every language; what the page shows in their place is its own matter.
 */
export const BUILT_IN: readonly string[] = phrases([
	'Columns',
	'Rows',
	'Picture',
	'Size',
	'HP',
	'Notes',
	'Statuses',
	'Dice',
	'Result',
	'Text'
]);

/** Finds a field whatever its capitals, so {firearms} reads Firearms. */
export const fieldOf = <F extends { label: string }>(
	t: { fields: readonly F[] },
	label: string
): F | undefined => t.fields.find((f) => f.label.toLowerCase() === label.trim().toLowerCase());
