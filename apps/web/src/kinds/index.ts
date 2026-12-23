// How each kind of field looks. A kind is a folder: Value.svelte draws it and changes it, on
// its thing's window and in the detail, and Settings.svelte, if it has any, opens under the
// field in the detail. Adding a folder is all it takes.
import type { Component } from 'svelte';
import type { FieldKind } from '../../worker/fields';
import type { ViewField, ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';
import type { SettingsProps } from '../settings';

export interface ValueProps {
	game: Game;
	thing: ViewThing;
	field: ViewField;
	/** For the label to point at. */
	id: string;
	/** Alone on its thing's page, as a note's text is, with no name beside it. */
	bare?: boolean;
}
interface ValueModule {
	default: Component<ValueProps>;
	/** Takes the whole width of its window. */
	wide?: boolean;
}
interface SettingsModule {
	default: Component<SettingsProps>;
}

const byKind = <M>(files: Record<string, M>) =>
	Object.fromEntries(Object.entries(files).map(([file, m]) => [file.split('/')[1], m])) as Partial<
		Record<FieldKind, M>
	>;

export const VALUES = byKind(
	import.meta.glob<ValueModule>('./*/Value.svelte', { eager: true })
) as Record<FieldKind, ValueModule>;
export const SETTINGS = byKind(
	import.meta.glob<SettingsModule>('./*/Settings.svelte', { eager: true })
);
