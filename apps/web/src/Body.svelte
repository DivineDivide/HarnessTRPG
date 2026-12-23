<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import FieldRow from './FieldRow.svelte';
	import type { Game } from './game.svelte';
	import Holds from './Holds.svelte';
	import SceneMap from './SceneMap.svelte';

	let { game, thing, list }: { game: Game; thing: ViewThing; list: boolean } = $props();

	/** Fields this window already draws, or that only shape it. */
	const DRAWN = ['Picture', 'Columns', 'Rows', 'Text'];
	const field = (key: string) => thing.fields.find((f) => f.key === key);
	const fields = $derived(thing.fields.filter((f) => !DRAWN.includes(f.key)));
	const text = $derived(thing.kind === 'note' ? field('Text') : undefined);
	const empty = $derived(!thing.fields.length && !game.holds(thing.id).length);
</script>

{#if thing.kind === 'scene' && thing.inside && !list}
	<div class="table desk"><SceneMap {game} {thing} /></div>
{:else}
	<div class="sheet">
		{#if thing.picture && thing.kind !== 'scene'}
			<img class={thing.kind} src={thing.picture} alt={thing.name} referrerpolicy="no-referrer" />
		{/if}
		{#if !thing.inside}
			<p class="muted">You can't look inside {thing.name}.</p>
		{:else}
			{#if text}<FieldRow {game} {thing} field={text} bare />{/if}
			{#if fields.length}
				<div class="fields">
					{#each fields as f (f.key)}<FieldRow {game} {thing} field={f} />{/each}
				</div>
			{/if}
			{#if thing.kind === 'move'}
				<button
					class="btn main roll"
					disabled={!thing.use}
					onclick={() => game.send({ t: 'press', id: thing.id })}
				>
					Roll
				</button>
			{/if}
			<Holds {game} {thing} />
			{#if empty}<p class="muted">Empty. Drop something in.</p>{/if}
		{/if}
	</div>
{/if}

<style>
	.table {
		display: grid;
		min-height: 100%;
		place-content: safe center;
	}
	.sheet {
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
	/* Two columns once the window is wide enough for them. */
	.fields {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
		gap: 0 24px;
		margin-bottom: 8px;
	}
	.fields :global(.tracked) {
		grid-column: 1 / -1;
	}
	.roll {
		width: 100%;
	}
</style>
