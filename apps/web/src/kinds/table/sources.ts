import { labelOf } from '../../../worker/fields';
import type { ViewField, ViewThing } from '../../../worker/protocol';
import type { Game } from '../../game.svelte';
import { t } from '../../text';

/** Every table this person may draw rows from, and the one it draws on now. */
export function sourceChoices(
	game: Game,
	thing: ViewThing,
	field: ViewField,
	now?: string,
	none = t('Nowhere')
) {
	const all = [...game.things.values()].flatMap((x) =>
		x.fields
			.filter((f) => f.kind === 'table' && !(x.id === thing.id && f.id === field.id))
			.map((f) => ({ value: `${x.id}!${f.id}`, label: `${x.name}: ${labelOf(f)}` }))
	);
	const known = !now || all.some((o) => o.value === now);
	return [
		{ value: '', label: none },
		...(known ? [] : [{ value: now!, label: t('A table you may not see') }]),
		...all
	];
}
