// The settings of a field that any kind can have, a file per part, shown under the field in
// the detail after its kind's own. Each says with `order` where it goes.
import type { Component } from 'svelte';
import type { ViewField, ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';

export interface SettingsProps {
	game: Game;
	thing: ViewThing;
	field: ViewField;
}

const files = import.meta.glob<{ default: Component<SettingsProps>; order: number }>('./*.svelte', {
	eager: true
});
export const PARTS = Object.values(files)
	.sort((a, b) => a.order - b.order)
	.map((m) => m.default);
