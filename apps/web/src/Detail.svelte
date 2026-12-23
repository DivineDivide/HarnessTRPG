<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import { KIND_LABEL } from './icons';
	import { SECTIONS } from './sections';
	import { t } from './text';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	/** A thing just made is named first: its name is ready to type over. */
	function ready(el: HTMLInputElement) {
		if (game.made !== thing.id) return;
		game.made = '';
		el.focus();
		el.select();
	}

	function rename(e: Event & { currentTarget: HTMLInputElement }) {
		const name = e.currentTarget.value.trim();
		if (name && name !== thing.name) game.send({ t: 'rename', id: thing.id, name });
		else e.currentTarget.value = thing.name;
	}
</script>

<p class="kind muted"><Icon name={thing.kind} />{t(KIND_LABEL[thing.kind])}</p>
{#if thing.edit}
	<input
		class="name names"
		aria-label={t('Name')}
		autocomplete="off"
		value={thing.name}
		maxlength="80"
		{@attach ready}
		onchange={rename}
		onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
	/>
{:else}
	<h2 class="name">{thing.name}</h2>
{/if}

{#each SECTIONS as Section (Section)}<Section {game} {thing} />{/each}

<style>
	.kind {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.kind :global(svg) {
		width: 15px;
		height: 15px;
	}
	.name {
		width: calc(100% + 12px);
		margin: 0 -6px 8px;
		padding: 2px 6px;
		border-color: transparent;
		font-size: 25px;
		overflow-wrap: anywhere;
		text-overflow: ellipsis;
	}
</style>
