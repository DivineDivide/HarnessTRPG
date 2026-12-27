import type { FieldKind } from '../../worker/fields';
import * as kinds from '../../worker/kinds';
import { READY } from '../../worker/kinds/table';
import { phrases } from '../../worker/say';

/** What the Add list offers: the kinds a person may pick, wherever the room says which. */
export const OFFERED: readonly FieldKind[] = (kinds as { PICKABLE?: readonly FieldKind[] })
	.PICKABLE ?? ['number', 'resource', 'text'];

/** Tables offered with their columns made. */
export const READY_TABLES: readonly ReadyTable[] = phrases(['Statuses']);
export type ReadyTable = keyof typeof READY;

export const KIND_WORD: Record<FieldKind, string> = phrases({
	number: 'Number',
	resource: 'Points',
	track: 'Boxes',
	text: 'Text',
	choice: 'Choice',
	tags: 'Tags',
	image: 'Picture',
	formula: 'Formula',
	table: 'Table',
	tree: 'Tree',
	clock: 'Clock'
});
