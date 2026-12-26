<script lang="ts">
	import { fieldOf } from '../../worker/fields';
	import type { ViewThing } from '../../worker/protocol';
	import type { Game } from '../game.svelte';
	import { tablesFor } from '../kinds/text/lists';
	import Drawn from './Drawn.svelte';
	import Held from './Held.svelte';

	/** Something a sheet holds, with all that is in it, as a picture shows it. */
	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const fields = $derived(thing.fields.filter((f) => !f.off));
	const tables = $derived(tablesFor(() => game.tables, thing.id));
	const dice = $derived(thing.kind === 'move' ? fieldOf({ fields }, 'Dice') : undefined);
</script>

<div class="held">
	<b>{thing.name}</b>
	{#if dice}
		{dice.value}
	{:else if thing.inside}
		{#each fields as field (field.id)}<Drawn {field} {tables} />{/each}
		{#each game.holds(thing.id) as inner (inner.id)}<Held {game} thing={inner} />{/each}
	{:else if thing.picture}
		<img src={thing.picture} alt={thing.name} referrerpolicy="no-referrer" />
	{/if}
</div>

<style>
	.held {
		overflow-wrap: anywhere;
	}
	.held :global(.held) {
		margin: 6px 0 0 14px;
	}
	b {
		font: var(--names-style) 700 16px/1.2 var(--names);
	}
	img {
		display: block;
		max-width: 160px;
	}
</style>
