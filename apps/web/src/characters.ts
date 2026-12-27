import type { ViewThing } from '../worker/protocol';

/** Everything in a room in the tree's order, the room first and what is folded away too. */
export const inTree = (at: ViewThing, holds: (id: string) => ViewThing[]): ViewThing[] => [
	at,
	...holds(at.id).flatMap((x) => inTree(x, holds))
];

/** A character that this person may look inside. */
export const isOpen = (x: ViewThing) => x.kind === 'character' && x.inside;

/**
 * The next open character after a thing in the tree's order, or the one before it, round at the
 * ends. So from the room itself it is the first or the last.
 */
export function walk(
	things: readonly ViewThing[],
	from: ViewThing,
	way: 'next' | 'back'
): ViewThing | undefined {
	const at = things.findIndex((x) => x.id === from.id);
	const others = [...things.slice(at + 1), ...things.slice(0, at)].filter(isOpen);
	return others.at(way === 'next' ? 0 : -1);
}

/** The character that a thing is, or else the nearest that holds it. */
export function characterOf(
	thing: ViewThing | undefined,
	get: (id: string) => ViewThing | undefined
): ViewThing | undefined {
	if (!thing || thing.kind === 'character') return thing;
	return thing.parent ? characterOf(get(thing.parent), get) : undefined;
}
