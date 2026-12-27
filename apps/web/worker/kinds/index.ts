// What the room does with each kind of field. A kind's file is its own: nothing else in the
// Worker asks which kind a field is.
import type { Field, FieldData, FieldKind } from '../fields';
import type { Table } from '../table';
import type { Thing, Viewer } from '../tree';
import { choice } from './choice';
import { clock } from './clock';
import { formula } from './formula';
import { image } from './image';
import { number } from './number';
import { resource } from './resource';
import { table } from './table';
import { tags } from './tags';
import { text } from './text';
import { track } from './track';
import { tree } from './tree';
import { phrases } from '../say';

/** Where a field is, and who types into it. */
export interface Typing {
	table: Table;
	v: Viewer;
	thing: Thing;
}

export interface KindRules {
	/** What typing this text makes of the field; refused with a reason when it can't be. */
	typed(f: Field, text: string, at: Typing): Partial<FieldData>;
	/** What {its name} puts into dice text. */
	fill(f: Field, at: Typing): string;
	/** What a new field holds when this is typed for it, where that isn't what `typed` makes. */
	first?(text: string): FieldData['value'] | undefined;
	/** All that a new field starts with when this is typed for it, in place of `first` and `typed`. */
	start?(text: string): Partial<FieldData>;
	/** What the log shows as "was → now". Without it the log says only that it changed. */
	brief?(f: Field): string | number;
}

export const KIND: Record<FieldKind, KindRules> = {
	number,
	resource,
	track,
	text,
	choice,
	tags,
	image,
	formula,
	table,
	tree,
	clock
};

/** The kinds a person can pick, in the order they are offered. */
export const PICKABLE: readonly FieldKind[] = [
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
];

/** And of a column, which can also be a button in every row. */
export const COLUMN_NAME = (kind: FieldKind | 'button'): string =>
	kind === 'button' ? phrases('Button') : KIND_NAME[kind];

export const KIND_NAME: Record<FieldKind, string> = phrases({
	number: 'Number',
	resource: 'Number with a most',
	track: 'Boxes to tick',
	text: 'Text',
	choice: 'Choice from a list',
	tags: 'Tags',
	image: 'Picture',
	formula: 'Formula',
	table: 'Table',
	tree: "Tree of a table's rows",
	clock: 'Clock'
});
