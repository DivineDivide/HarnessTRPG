<script lang="ts">
	import type { ViewThing } from '../../worker/protocol';
	import type { Game } from '../game.svelte';
	import { t } from '../text';
	import ThingButton from '../ThingButton.svelte';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const lying = $derived(game.tray(thing));
	const carried = $derived(game.carried);
	const lifted = $derived(
		!!carried?.thing.take && carried.thing.parent === thing.id && carried.thing.x !== undefined
	);
</script>

{#if lying.length || lifted}
	<div
		class="tray"
		class:bar={!lying.length}
		class:over={carried?.land?.tray && carried.land.on === thing.id}
		role="group"
		aria-label={t('Off the map')}
		data-tray={thing.id}
	>
		<span>{lying.length ? t('Off the map') : t('Drop it here to take it off the map')}</span>
		{#each lying as x (x.id)}
			<div class="cell"><ThingButton {game} thing={x} look="token" tray={thing.id} /></div>
		{/each}
	</div>
{/if}

<style>
	.tray {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		gap: 0 26px;
		min-height: 84px;
		max-height: 148px;
		padding: 0 20px 6px;
		overflow: auto;
		border-top: var(--edge);
		background: var(--paper);
	}
	span {
		flex: 1 0 100%;
		margin: 2px -10px;
		color: var(--muted);
		font-size: 13px;
	}
	.cell {
		width: 48px;
		height: 54px;
		padding-bottom: 12px;
	}
	.over {
		background: var(--red-soft);
		box-shadow: inset 0 0 0 3px var(--red);
	}
	/* Empty, it is only a place to drop: over the window's title, where it hides no square. */
	.bar {
		position: absolute;
		z-index: 1;
		inset: 0 0 auto;
		align-items: center;
		justify-content: center;
		height: 38px;
		min-height: 0;
		padding: 0;
		border: 0;
		outline: 1px dashed var(--red);
		outline-offset: -5px;
	}
	.bar span {
		flex: none;
		margin: 0;
		color: var(--ink);
		font-weight: 600;
	}
	@media (max-width: 700px) {
		.bar {
			height: 46px;
		}
	}
</style>
