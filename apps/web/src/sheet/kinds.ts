import type { FieldKind } from '../../worker/fields';
import * as kinds from '../../worker/kinds';

/** What the Add list offers: the kinds a person may pick, wherever the room says which. */
export const OFFERED: readonly FieldKind[] = (kinds as { PICKABLE?: readonly FieldKind[] })
	.PICKABLE ?? ['number', 'resource', 'text'];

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
