import type { ViewThing } from '../worker/protocol';
import type { Kind } from '../worker/tree';

const HOLDERS: ReadonlySet<Kind> = new Set<Kind>(['room', 'scene', 'character', 'backpack']);

/**
 * What a copy is pasted into: the selected thing if it is for holding others, or else what holds
 * that. One of the copied kind stands beside it, so a copy just pasted can be pasted again.
 */
export function pastesInto(selected: ViewThing, copied: Kind): string {
	const holds = HOLDERS.has(selected.kind) && selected.kind !== copied;
	return holds ? selected.id : (selected.parent ?? selected.id);
}
