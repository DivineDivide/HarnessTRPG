import { valueOf } from '../../../worker/fields';
import type { ViewField, ViewThing } from '../../../worker/protocol';
import type { Game } from '../../game.svelte';

/** Turns a clock from the reading on this screen, so that two who press at once turn it once. */
export const turn = (game: Game, thing: ViewThing, field: ViewField, to: 'next' | 'back') =>
	game.ask({ t: to, id: thing.id, field: field.id, at: valueOf(field) as number });

const clocksOn = (t: ViewThing) => t.fields.filter((f) => f.kind === 'clock');

/** The first clock this person may press: the room's, then by the tree. */
export function firstClock(game: Game): { thing: ViewThing; field: ViewField } | undefined {
	const find = (thing: ViewThing | undefined): ReturnType<typeof firstClock> => {
		if (!thing) return undefined;
		const [field] = thing.edit ? clocksOn(thing) : [];
		if (field) return { thing, field };
		for (const x of game.holds(thing.id)) {
			const at = find(x);
			if (at) return at;
		}
	};
	return find(game.things.get(game.conn.view?.room ?? ''));
}
