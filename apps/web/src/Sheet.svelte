<script lang="ts">
	import { arranged } from '../worker/spots';
	import FieldRow from './FieldRow.svelte';
	import Holds from './Holds.svelte';
	import Arranged from './sheet/Arranged.svelte';
	import { t } from './text';
	import type { BodyProps } from './bodies';

	let { game, thing }: BodyProps = $props();

	/** Fields this window already draws, or that only shape it. */
	const DRAWN = ['Picture', 'Columns', 'Rows', 'Text'];
	const fields = $derived(thing.fields.filter((f) => !f.off && !DRAWN.includes(f.label)));
	const text = $derived(
		thing.kind === 'note' ? thing.fields.find((f) => f.label === 'Text' && !f.off) : undefined
	);
	const placed = $derived(arranged(thing) || (thing.edit && game.desk.arranging === thing.id));
	const empty = $derived(!thing.fields.length && !game.holds(thing.id).length);
</script>

{#if placed}
	<Arranged {game} {thing} />
{:else}
	<div class="sheet">
		{#if thing.picture && thing.kind !== 'scene'}
			<img class={thing.kind} src={thing.picture} alt={thing.name} referrerpolicy="no-referrer" />
		{/if}
		{#if text}<FieldRow {game} {thing} field={text} bare />{/if}
		{#if fields.length}
			<div class="fields">
				{#each fields as f (f.id)}<FieldRow {game} {thing} field={f} />{/each}
			</div>
		{/if}
		{#if thing.kind === 'move'}
			<button
				class="btn main roll"
				disabled={!thing.use}
				onclick={() => game.ask({ t: 'press', id: thing.id })}
			>
				{t('Roll')}
			</button>
		{/if}
		<Holds {game} {thing} />
		{#if empty}<p class="muted">{t('Empty. Drop something in.')}</p>{/if}
	</div>
{/if}

<style>
	.sheet {
		padding: 12px 14px;
	}
	img {
		display: block;
		max-width: 100%;
		margin-bottom: 10px;
		border: var(--edge);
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
	.fields :global(.wide) {
		grid-column: 1 / -1;
	}
	.roll {
		width: 100%;
	}
</style>
