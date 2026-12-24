<script lang="ts">
	import { keepOn } from 'engine/board';
	import type { ViewThing } from '../worker/protocol';
	import { mapSize } from '../worker/tree';
	import { CELL } from './desk.svelte';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import { squaresOf } from './scene/tokens.svelte';
	import ThingButton from './ThingButton.svelte';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	interface Drawn {
		across: number;
		x: number;
		y: number;
	}

	const size = $derived(mapSize(thing));
	const { columns, rows } = $derived(size);
	const tokens = $derived.by(() => {
		const cells = new Map<string, number>();
		return game.holds(thing.id).flatMap((t) => {
			const at = game.tokens.at(t);
			if (!at) return [];
			const across = squaresOf(t, size);
			// A map made smaller keeps its things in reach, at its edge.
			const x = keepOn(at.x, across, columns);
			const y = keepOn(at.y, across, rows);
			if (at.by) return { t, across, x: x * CELL, y: y * CELL, by: at.by };
			const cell = `${x},${y},${across}`;
			const under = cells.get(cell) ?? 0;
			cells.set(cell, under + 1);
			return { t, across, x: x * CELL + under * 9, y: y * CELL + under * 9, back: at.back };
		});
	});
	const big = $derived(tokens.filter((a) => a.across > 1));
	const covers = (a: Drawn, b: Drawn) =>
		a.across > b.across &&
		[b.x - a.x, b.y - a.y].every((n) => n >= 0 && n < (a.across - b.across + 1) * CELL);
	/** This person's drag, while it is over this map. */
	const hand = $derived.by(() => {
		const { land, thing: t } = game.carried ?? {};
		if (!t || !land?.at || !land.cell || land.on !== thing.id) return undefined;
		return { t, at: land.at, cell: land.cell, across: squaresOf(t, size) };
	});
	const lifted = $derived(hand?.t.id);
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
	{#if hand}
		<div
			class="landing"
			style:left="{hand.cell.x * CELL}px"
			style:top="{hand.cell.y * CELL}px"
			style:width="{hand.across * CELL}px"
			style:height="{hand.across * CELL}px"
		></div>
	{/if}
	{#each tokens as { t, across, x, y, by, back } (t.id)}
		<div
			class="cell"
			class:held={by}
			class:back
			class:lifted={lifted === t.id}
			class:atop={big.some((a) => covers(a, { across, x, y }))}
			style:left="{x + 3}px"
			style:top="{y + 3}px"
			style:--across={across}
			style:--tint={by && game.together.tint(by)}
			data-across={across}
		>
			<ThingButton {game} thing={t} look="token" />
			{#if t.marked}<span class="aim"><Icon name="mark" /></span>{/if}
			{#if by}
				<b class="by">{game.nameOf(by)}</b>
			{/if}
		</div>
	{/each}
	{#if hand}
		<div
			class="cell hand"
			style:left="{hand.at.x * CELL + 3}px"
			style:top="{hand.at.y * CELL + 3}px"
			style:--across={hand.across}
			aria-hidden="true"
		>
			<ThingButton {game} thing={hand.t} look="token" />
		</div>
	{/if}
</div>

<style>
	/* A map is a printed sheet, so it stays light in the dark. */
	.map {
		position: relative;
		isolation: isolate;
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
	.landing {
		position: absolute;
		box-shadow: inset 0 0 0 2px var(--red);
		background: var(--red-soft);
		opacity: 0.6;
		pointer-events: none;
	}
	/* Big ones lie under small ones, which would be out of reach there. */
	.cell {
		position: absolute;
		z-index: calc(9 - var(--across));
		width: calc(var(--across) * 48px - 6px);
		height: calc(var(--across) * 48px - 6px);
	}
	.aim {
		position: absolute;
		inset: -3px;
		color: var(--red);
		pointer-events: none;
	}
	.aim :global(svg) {
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 0 1px var(--paper));
	}
	.hand {
		z-index: 10;
		pointer-events: none;
	}
	.lifted {
		opacity: 0.35;
	}
	.atop :global(.token:not(.on, .over) .mark) {
		box-shadow: 0 0 0 2px var(--paper);
	}
	/* From one message to the next, so that ten a second look like one movement. */
	.held {
		z-index: 9;
		outline: 2px solid var(--tint);
		transition:
			left 0.1s linear,
			top 0.1s linear;
	}
	.back {
		transition:
			left 0.25s ease-out,
			top 0.25s ease-out;
	}
	.by {
		position: absolute;
		bottom: calc(100% + 2px);
		left: -2px;
		padding: 0 5px;
		background: var(--tint);
		color: #fff;
		font-size: 12px;
		white-space: nowrap;
		pointer-events: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.held,
		.back {
			transition: none;
		}
	}
</style>
