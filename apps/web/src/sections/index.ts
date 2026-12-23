// The detail of the selected thing, top to bottom: a file per part. Each says with `order`
// where it goes, and draws nothing for a thing it doesn't concern.
import type { Component } from 'svelte';
import type { ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';

export interface SectionProps {
	game: Game;
	thing: ViewThing;
}

const files = import.meta.glob<{ default: Component<SectionProps>; order: number }>('./*.svelte', {
	eager: true
});
export const SECTIONS = Object.values(files)
	.sort((a, b) => a.order - b.order)
	.map((m) => m.default);
