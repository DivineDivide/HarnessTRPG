import type { FieldKind } from '../../worker/fields';
import * as kinds from '../../worker/kinds';
import { READY } from '../../worker/kinds/table';

/** What the Add list offers: the kinds a person may pick, wherever the room says which. */
export const OFFERED: readonly FieldKind[] = (kinds as { PICKABLE?: readonly FieldKind[] })
	.PICKABLE ?? ['number', 'resource', 'text'];

/** Tables offered with their columns made. */
export const READY_TABLES = Object.keys(READY) as ReadyTable[];
export type ReadyTable = keyof typeof READY;

export const KIND_WORD: Record<FieldKind, string> = {
	number: 'Number',
	resource: 'Points',
	track: 'Boxes',
	text: 'Text',
	choice: 'Choice',
	tags: 'Tags',
	image: 'Picture',
	formula: 'Formula',
	table: 'Table',
	clock: 'Clock'
};
