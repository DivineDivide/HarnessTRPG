<script lang="ts">
	import { untrack } from 'svelte';
	import Places from '../scene/Places.svelte';
	import SceneMap from '../SceneMap.svelte';
	import Tray from '../scene/Tray.svelte';
	import type { BodyProps } from '.';

	let { game, thing }: BodyProps = $props();

	const places = $derived(
		game.desk.win(thing.id)?.places && game.holds(thing.id).some((x) => x.kind === 'scene')
	);
	const tray = $derived(game.tray(thing).length > 0);
	$effect(() => {
		void tray;
		untrack(() => game.refit(thing));
	});
</script>

{#if places}
	<Places {game} {thing} />
{:else}
	<div class="scene">
		<div class="table desk"><SceneMap {game} {thing} /></div>
		<Tray {game} {thing} />
	</div>
{/if}

<style>
	.scene {
		display: flex;
		flex-direction: column;
		height: 100%;
	}
	.table {
		display: grid;
		flex: 1;
		overflow: auto;
		place-content: safe center;
	}
</style>
