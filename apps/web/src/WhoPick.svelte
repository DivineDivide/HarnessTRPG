<script lang="ts">
	import type { Who } from '../worker/tree';
	import { label } from './accounts';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import Select from './Select.svelte';

	let {
		game,
		title,
		who,
		nobody,
		pick
	}: { game: Game; title: string; who: Who; nobody: string; pick: (who: Who) => void } = $props();

	const uid = $props.id();
	const players = $derived(
		game.conn
			.view!.people.map((p) => p.id)
			.filter((p) => p !== game.conn.view!.gm && p !== game.me.id)
	);
	/** An owner is always let in, so for them a list of only themselves is nobody else. */
	const named = $derived(who === 'all' ? [] : who.filter((p) => game.me.gm || p !== game.me.id));
	let choosing = $state(false);
	const shown = $derived(who === 'all' ? 'all' : named.length || choosing ? 'some' : 'none');

	function choose(to: string) {
		choosing = to === 'some';
		if (to === 'all') pick('all');
		else if (to === 'none' || who === 'all') pick([]);
	}
	const toggle = (p: string) =>
		pick(named.includes(p) ? named.filter((x) => x !== p) : [...named, p]);
</script>

<div class="line">
	<label for={uid}>{title}</label>
	<Select
		id={uid}
		value={shown}
		onpick={choose}
		options={[
			{ value: 'all', label: 'Everyone' },
			{ value: 'none', label: nobody },
			{ value: 'some', label: 'Chosen people' }
		]}
	/>
</div>
{#if shown === 'some'}
	<div class="people" role="group" aria-label={title}>
		{#each players as p (p)}
			{@const on = named.includes(p)}
			<button class:on aria-pressed={on} onclick={() => toggle(p)}>
				{#if on}<Icon name="check" />{/if}
				{label(p)}
			</button>
		{:else}
			<span class="muted">No player has joined yet.</span>
		{/each}
	</div>
{/if}

<style>
	.people {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: 2px 0 8px 94px;
	}
	button {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: calc(var(--hit) - 4px);
		padding: 0 10px;
		border: 1px solid var(--ink);
	}
	button:hover {
		background: var(--soft);
	}
	.on,
	.on:hover {
		background: var(--ink);
		color: var(--paper);
	}
	button :global(svg) {
		width: 12px;
		height: 12px;
	}
</style>
