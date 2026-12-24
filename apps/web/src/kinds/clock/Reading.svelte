<script lang="ts">
	import type { ViewField, ViewThing } from '../../../worker/protocol';
	import type { Game } from '../../game.svelte';
	import { drivenBy } from '../../rules/hint';
	import { t } from '../../text';

	/** What a clock shows. Pressed, it lists what it drives of all that this person may change. */
	let {
		game,
		thing,
		field,
		id,
		text,
		clock
	}: {
		game: Game;
		thing: ViewThing;
		field: ViewField;
		id: string;
		text: string;
		clock: string;
	} = $props();

	let button: HTMLButtonElement;
	let open = $state(false);
	let place = $state('');
	const driven = $derived(open ? drivenBy(game, thing, field) : []);

	function toggling(e: ToggleEvent) {
		open = e.newState === 'open';
		if (!open) return;
		const r = button.getBoundingClientRect();
		const { clientWidth: w, clientHeight: h } = document.documentElement;
		const up = r.top > h - r.bottom;
		place = [
			`max-height:${(up ? r.top : h - r.bottom) - 12}px`,
			up ? `bottom:${h - r.top + 4}px` : `top:${r.bottom + 4}px`,
			r.left > w / 2 ? `right:${w - r.right}px` : `left:${r.left}px`
		].join(';');
	}
</script>

<button
	bind:this={button}
	{id}
	type="button"
	class="reading"
	aria-label={t('{clock} {n}: what it drives', { clock, n: text })}
	aria-expanded={open}
	data-tip={t('What {clock} drives', { clock })}
	popovertarget="{id}-drives"
>
	{text}
</button>
<div id="{id}-drives" class="drives" popover="auto" style={place} onbeforetoggle={toggling}>
	{#if open}
		<p class="muted">{t('What {clock} drives', { clock })}</p>
		<ul>
			{#each driven as x (x.key)}
				<li>
					<button type="button" onclick={() => game.desk.select(x.thing.id)}>{x.label}</button>
				</li>
			{:else}
				<li class="none">{t('No rule of yours hears it yet.')}</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.reading {
		min-width: 40px;
		min-height: var(--hit);
		padding: 3px 6px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}
	@media (hover: hover) {
		.reading:hover,
		li button:hover {
			background: var(--soft);
		}
	}
	.drives {
		position: fixed;
		inset: auto;
		width: max-content;
		max-width: min(300px, calc(100vw - 16px));
		margin: 0;
		padding: 8px 0;
		overflow: auto;
		border: var(--edge);
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 14px 30px -12px rgb(0 0 0 / 0.5);
	}
	p,
	.none,
	li button {
		width: 100%;
		padding: 3px 12px;
		overflow-wrap: anywhere;
		font-weight: 400;
	}
	li button {
		min-height: var(--hit);
	}
</style>
