<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import { BODIES } from './bodies';
	import Sheet from './Sheet.svelte';
	import type { Game } from './game.svelte';
	import { t } from './text';

	let { game, thing, list }: { game: Game; thing: ViewThing; list: boolean } = $props();
	const Own = $derived((!list && BODIES[thing.kind]) || Sheet);
</script>

{#if thing.inside}
	<Own {game} {thing} {list} />
{:else}
	<div class="shut">
		{#if thing.picture && thing.kind !== 'scene'}
			<img class={thing.kind} src={thing.picture} alt={thing.name} referrerpolicy="no-referrer" />
		{/if}
		<p class="muted">{t("You can't look inside {thing}.", { thing: thing.name })}</p>
	</div>
{/if}

<style>
	.shut {
		padding: 12px 14px;
	}
	img {
		display: block;
		max-width: 100%;
		margin-bottom: 10px;
		border: 1px solid var(--ink);
	}
	img.character {
		width: 96px;
		height: 96px;
		object-fit: cover;
	}
</style>
