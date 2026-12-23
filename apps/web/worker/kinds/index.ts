// What the room does with each kind of field. A kind's file is its own: nothing else in the
// Worker asks which kind a field is.
import type { Field, FieldData, FieldKind } from '../fields';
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

export interface KindRules {
	/** What typing this text makes of the field; refused with a reason when it can't be. */
	typed(f: Field, text: string): Partial<FieldData>;
	/** What {its name} puts into dice text. */
	fill(f: Field): string;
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
	clock
};
