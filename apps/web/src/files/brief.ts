import type { Resource, Row } from 'engine/doc';
import type { SystemField } from '../../worker/system';
import { t } from '../text';

/** What a field holds, in a line. */
export function brief({ kind, value }: SystemField): string {
	switch (kind) {
		case 'resource': {
			const { cur, max } = value as Resource;
			return `${cur} / ${max}`;
		}
		case 'track': {
			const boxes = value as boolean[];
			return `${boxes.filter(Boolean).length} / ${boxes.length}`;
		}
		case 'tags':
			return (value as string[]).join(', ');
		case 'table': {
			const n = (value as Row[]).length;
			return n === 1 ? t('1 row') : t('{n} rows', { n });
		}
		case 'image':
			return value ? t('A picture') : '';
		// The id of a row, which says nothing to a person.
		case 'tree':
			return '';
		default:
			return String(value ?? '');
	}
}
