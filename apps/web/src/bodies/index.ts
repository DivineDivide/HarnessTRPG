// What a thing's window shows, a file per kind of thing. A kind without one gets Sheet.
import type { Component } from 'svelte';
import type { ViewThing } from '../../worker/protocol';
import type { Kind } from '../../worker/tree';
import type { Game } from '../game.svelte';

export interface BodyProps {
	game: Game;
	thing: ViewThing;
	/** Asked for as a list instead of its own way. */
	list: boolean;
}

const files = import.meta.glob<{ default: Component<BodyProps> }>('./*.svelte', {
	eager: true
});
export const BODIES = Object.fromEntries(
	Object.entries(files).map(([file, m]) => [file.slice(2, -7), m.default])
) as Partial<Record<Kind, Component<BodyProps>>>;
