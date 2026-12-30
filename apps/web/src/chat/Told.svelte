<script lang="ts">
	import type { Words } from '../../worker/say';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { translated } from '../language.svelte';
	import { named } from '../named';
	import { bitsOf } from './lines';

	/** A sentence, whose names open their things. One that isn't there to open is only a name. */
	let { game, words, still = false }: { game: Game; words: Words; still?: boolean } = $props();

	const bits = $derived(
		bitsOf(named(words, translated), translated).map((bit) => ({
			...bit,
			thing: bit.id ? game.things.get(bit.id) : undefined
		}))
	);
</script>

{#each bits as { text, name, as, thing }, i (i)}
	{#if thing && !still}
		<button type="button" class="link {as}" onclick={() => game.open(thing.id)}>
			{#if as !== 'place'}<Icon name={thing.kind} />{/if}{text}
		</button>
	{:else if name}
		<span class="link {as}" class:gone={!thing}>{text}</span>
	{:else if as === 'now'}
		<b>{text}</b>
	{:else}
		<span class="said">{text}</span>
	{/if}
{/each}

<style>
	/* In the flow of the words, so that a long name breaks where they do. */
	.link {
		display: inline;
		font-weight: 600;
		text-align: start;
		overflow-wrap: anywhere;
	}
	button.link {
		text-decoration: underline 1px var(--rule);
		text-underline-offset: 3px;
	}
	.place {
		font-weight: 400;
	}
	.gone {
		color: var(--muted);
		font-weight: 400;
	}
	.link :global(svg) {
		width: 13px;
		height: 13px;
		margin-right: 3px;
		color: var(--muted);
		vertical-align: -1.5px;
	}
	b {
		font-variant-numeric: lining-nums tabular-nums;
	}
	.said {
		white-space: pre-wrap;
	}
	@media (hover: hover) {
		button.link:hover,
		button.link:hover :global(svg) {
			background: var(--ink);
			color: var(--paper);
		}
	}
	/* A finger needs more room than a line of words has, and the words stay where they are. */
	@media (pointer: coarse) {
		button.link {
			position: relative;
		}
		button.link::after {
			position: absolute;
			inset: -9px 0;
			content: '';
		}
	}
</style>
