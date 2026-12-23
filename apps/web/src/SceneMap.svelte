<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import { mapSize } from '../worker/tree';
	import { CELL } from './desk.svelte';
	import type { Game } from './game.svelte';
	import ThingButton from './ThingButton.svelte';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const { columns, rows } = $derived(mapSize(thing));
	const tokens = $derived.by(() => {
		const cells = new Map<string, number>();
		return game.holds(thing.id).map((t) => {
			// A map made smaller keeps its things in reach, at its edge.
			const x = Math.min(columns - 1, t.x ?? 0);
			const y = Math.min(rows - 1, t.y ?? 0);
			const under = cells.get(`${x},${y}`) ?? 0;
			cells.set(`${x},${y}`, under + 1);
			return { t, x: x * CELL + under * 9, y: y * CELL + under * 9 };
		});
	});
</script>

<div
	class="map"
	class:over={game.carried?.over === thing.id}
	data-drop={thing.id}
	data-map="{columns}x{rows}"
	style:width="{columns * CELL}px"
	style:height="{rows * CELL}px"
>
	{#if thing.picture}
		<img src={thing.picture} alt="" draggable="false" referrerpolicy="no-referrer" />
	{/if}
	<div class="lines" style:background-size="{CELL}px {CELL}px"></div>
	{#each tokens as { t, x, y } (t.id)}
		<div class="cell" style:left="{x + 3}px" style:top="{y + 3}px">
			<ThingButton {game} thing={t} look="token" />
		</div>
	{/each}
</div>

<style>
	/* A map is a printed sheet, so it stays light in the dark. */
	.map {
		position: relative;
		color-scheme: light;
		background: var(--paper);
	}
	.over {
		outline: 2px solid var(--red);
		outline-offset: -2px;
	}
	img,
	.lines {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	img {
		object-fit: fill;
	}
	.lines {
		background-image:
			linear-gradient(rgb(0 0 0 / 0.13) 1px, transparent 1px),
			linear-gradient(90deg, rgb(0 0 0 / 0.13) 1px, transparent 1px);
	}
	.cell {
		position: absolute;
		width: 42px;
		height: 42px;
	}
</style>
