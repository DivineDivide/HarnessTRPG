<script module lang="ts">
	export const order = 6;
</script>

<script lang="ts">
	import { written } from '../shortcuts.svelte';
	import { mapKeys } from '../thingkeys';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	const all = $derived(mapKeys(thing, game.things.get(thing.parent ?? '')));
</script>

{#if all.length}
	<div class="buttons">
		{#each all as { keys, does, send } (keys)}
			<button class="btn" data-tip="{does} ({written(keys)})" onclick={() => game.send(send)}>
				{does}
			</button>
		{/each}
	</div>
{/if}

<style>
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 8px;
	}
</style>
