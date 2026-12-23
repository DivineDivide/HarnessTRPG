<script lang="ts">
	import type { Game } from './game.svelte';
	import { surfaceOf } from './pointers.svelte';

	let { game, id }: { game: Game; id: string } = $props();

	// None yet when a window opens where somebody's pointer already is.
	let layer = $state<HTMLElement>();
	let scrolls = $state(0);

	const shown = $derived.by(() => {
		void scrolls;
		const here = Object.entries(game.pointers.points).filter(([, p]) => p.on === id);
		const surface =
			here.length && layer && surfaceOf(layer.parentElement!)?.getBoundingClientRect();
		if (!layer || !surface) return [];
		const own = layer.getBoundingClientRect();
		return here.map(([who, p]) => ({
			who,
			person: who.split('~')[0],
			x: surface.left - own.left + p.x * surface.width,
			y: surface.top - own.top + p.y * surface.height
		}));
	});
</script>

<svelte:window onscrollcapture={() => shown.length && scrolls++} />

<div class="layer" aria-hidden="true" bind:this={layer}>
	{#each shown as p (p.who)}
		<div style:transform="translate({p.x}px, {p.y}px)" style:--tint={game.together.tint(p.person)}>
			<svg viewBox="0 0 14 18"><path d="M1 1v14l4-3.4L7.6 17l2.2-1-2.5-5.2 5.2-.4z" /></svg>
			<b>{game.nameOf(p.person)}</b>
		</div>
	{/each}
</div>

<style>
	.layer {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.layer > div {
		position: absolute;
		top: 0;
		left: 0;
		transition: transform 70ms linear;
	}
	svg {
		display: block;
		width: 14px;
		height: 18px;
		fill: var(--tint);
		stroke: #fff;
		stroke-width: 1.2;
	}
	b {
		position: absolute;
		top: 16px;
		left: 11px;
		padding: 0 5px;
		background: var(--tint);
		color: #fff;
		font-size: 12px;
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.layer > div {
			transition: none;
		}
	}
</style>
