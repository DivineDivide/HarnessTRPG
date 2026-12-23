<script lang="ts">
	import SceneMap from '../SceneMap.svelte';
	import type { BodyProps } from '.';

	let { game, thing }: BodyProps = $props();
</script>

<div class="table desk"><SceneMap {game} {thing} /></div>

<style>
	.table {
		display: grid;
		min-height: 100%;
		place-content: safe center;
	}
</style>
