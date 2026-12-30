import type { ClientMessage, ViewThing } from '../worker/protocol';
import { t } from './text';

export interface ThingKey {
	keys: string;
	does: string;
	send: ClientMessage;
}

/** What is done with a thing on its scene's map, or beside it. */
export function mapKeys(thing: ViewThing, holder: ViewThing | undefined): ThingKey[] {
	if (holder?.kind !== 'scene') return [];
	const { id, marked, take } = thing;
	const off = thing.x === undefined;
	const mark = {
		keys: 'm',
		does: marked ? t('Take the mark off') : t('Mark it'),
		send: { t: 'mark', id, on: !marked }
	} as const;
	const put = {
		keys: 'p',
		does: off ? t('Put it on the map') : t('Take it off the map'),
		send: { t: off ? 'move' : 'offMap', id, to: holder.id }
	} as const;
	return [...(off ? [] : [mark]), ...(take ? [put] : [])];
}

/** The keys that change this thing, as far as `me` may. */
export function thingKeys(thing: ViewThing, holder: ViewThing | undefined, me: string): ThingKey[] {
	const { id, edit, seen } = thing;
	const out = mapKeys(thing, holder);
	if (edit && holder?.edit)
		out.push({
			keys: 'mod+d',
			does: t('Copy it beside itself'),
			send: { t: 'copy', id, to: holder.id }
		});
	if (!edit || !seen) return out;
	// Two keys, so that a slip of the hand never shows the players a secret.
	if (seen === 'all' || seen.some((p) => p !== me))
		out.push({ keys: 'h', does: t('Hide it'), send: { t: 'seen', id, who: [] } });
	if (seen !== 'all')
		out.push({
			keys: 'shift+h',
			does: t('Let everyone see it'),
			send: { t: 'seen', id, who: 'all' }
		});
	return out;
}
