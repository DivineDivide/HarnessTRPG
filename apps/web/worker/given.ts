// What a formula or a rule can ask of a thing that has no field for it: where it stands, what is
// marked, and where the group is. Each has an id that no field is given.
import type { Name } from 'engine/formula';
import type { Kind } from './tree';

export type Given = '_across' | '_down' | '_marked' | '_mark' | '_place';

/** Those a rule may set, by the coordinate each one is. */
export const SQUARE = { _across: 'x', _down: 'y' } as const;

/** What a scene sets off beside its Moves, heard as `<its id>!<this>`, as a button is. */
export const EVENTS = {
	/** Something on its map is marked. */
	mark: '_mark',
	/** The group arrives in it. */
	go: '_go',
	/** The group arrives in it, or in any scene inside it. */
	within: '_in'
} as const;
export const isEvent = (id: string) => (Object.values(EVENTS) as string[]).includes(id);

const TOKEN: [Given, string, Name['kind']][] = [
	['_across', 'Across', 'number'],
	['_down', 'Down', 'number'],
	['_marked', 'Marked', 'formula']
];

/** What can be asked of a thing by name, `own` when it is asked of itself. */
export const givenOf = (t: { kind: Kind }, own: boolean): Name[] =>
	[
		...(t.kind === 'room' ? [] : TOKEN),
		...(t.kind === 'scene' ? [['_mark', 'Mark', 'formula'] as const] : []),
		...(own ? [['_place', 'Place', 'formula'] as const] : [])
	].map(([id, label, kind]) => ({ id, label, kind, given: true as const }));
