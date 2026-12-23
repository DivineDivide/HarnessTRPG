// What people see of each other that is never kept, such as a token on its way: a file per
// topic, as in `topics/`. The room passes it on to those its rule names and forgets it, so it
// has no answer, no log line and no undo. Each one wakes the room, so a page sends at most ten
// a second, and only while something moves.
import type { Table } from '../table';
import type { Viewer } from '../tree';
import { drag } from './drag';
import { typing } from './typing';

/** Who hears of it, or undefined for a message that makes no sense: anyone can send one by hand. */
export type LiveRule<M> = (table: Table, v: Viewer, m: M) => ((r: Viewer) => boolean) | undefined;

export const live = { ...drag, ...typing };

type Rules = typeof live;
export type LiveMessage = {
	[L in keyof Rules]: { live: L } & Parameters<Rules[L]>[2];
}[keyof Rules];
