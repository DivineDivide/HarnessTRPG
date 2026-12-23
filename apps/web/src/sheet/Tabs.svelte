<script lang="ts">
	import type { ViewThing } from '../../worker/protocol';
	import { newId } from '../../worker/tree';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { t } from '../text';

	let {
		game,
		sheet,
		tab,
		laying,
		pick
	}: {
		game: Game;
		sheet: ViewThing;
		tab: string;
		laying: boolean;
		pick: (tab: string) => void;
	} = $props();

	const tabs = $derived(sheet.tabs!);
	const at = $derived(tabs.findIndex((x) => x.id === tab));

	function add() {
		const id = newId();
		const name = t('Tab {n}', { n: tabs.length + 1 });
		game.send({ t: 'addTab', id: sheet.id, tab: id, name });
		pick(id);
	}

	function rename(e: Event & { currentTarget: HTMLInputElement }) {
		const name = e.currentTarget.value.trim();
		if (name && name !== tabs[at].name) game.send({ t: 'renameTab', id: sheet.id, tab, name });
		else e.currentTarget.value = tabs[at].name;
	}
	const move = (to: number) => game.send({ t: 'moveTab', id: sheet.id, tab, to });
</script>

<div class="tabs" role="group" aria-label={t('Tabs of {thing}', { thing: sheet.name })}>
	{#each tabs as x, i (x.id)}
		{#if laying && i === at}
			<span class="tab at">
				{#if tabs.length > 1}
					<button
						class="flip"
						aria-label={t('Move {tab} left', { tab: x.name })}
						data-tip={t('Move it left')}
						disabled={!i}
						onclick={() => move(i - 1)}
					>
						<Icon name="fold" />
					</button>
				{/if}
				<input
					aria-label={t('Name of the tab')}
					autocomplete="off"
					maxlength="40"
					value={x.name}
					onchange={rename}
					onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
				/>
				{#if tabs.length > 1}
					<button
						aria-label={t('Move {tab} right', { tab: x.name })}
						data-tip={t('Move it right')}
						disabled={i === tabs.length - 1}
						onclick={() => move(i + 1)}
					>
						<Icon name="fold" />
					</button>
					<button
						aria-label={t('Delete {tab}', { tab: x.name })}
						data-tip={t('Delete the tab once it is empty')}
						onclick={() => game.send({ t: 'removeTab', id: sheet.id, tab })}
					>
						<Icon name="close" />
					</button>
				{/if}
			</span>
		{:else}
			<button class="tab" class:at={i === at} aria-current={i === at} onclick={() => pick(x.id)}>
				{x.name}
			</button>
		{/if}
	{/each}
	{#if laying}
		<button class="more" aria-label={t('Add a tab')} data-tip={t('Add a tab')} onclick={add}>
			<Icon name="plus" />
		</button>
	{/if}
</div>

<style>
	.tabs {
		display: flex;
		flex: none;
		min-height: 36px;
		overflow-x: auto;
		border-bottom: var(--edge);
		background: var(--soft);
		scrollbar-width: none;
	}
	.tab {
		display: flex;
		flex: none;
		align-items: center;
		min-height: var(--hit);
		padding: 0 14px;
		border-right: 1px solid var(--hair);
		border-radius: 0;
		color: var(--muted);
		white-space: nowrap;
	}
	button.tab:hover {
		color: var(--ink);
	}
	.at {
		background: var(--paper);
		box-shadow: inset 0 -3px var(--red);
		color: var(--ink);
		font-weight: 600;
	}
	span.tab {
		padding: 0 4px;
	}
	input {
		width: auto;
		min-width: 5ch;
		max-width: 24ch;
		border: 0;
		background: none;
		field-sizing: content;
	}
	span button,
	.more {
		display: grid;
		flex: none;
		place-items: center;
		min-width: 26px;
		min-height: var(--hit);
		color: var(--muted);
	}
	.more {
		min-width: 36px;
	}
	button:hover:not(:disabled) {
		color: var(--ink);
	}
	button:disabled {
		opacity: 0.35;
	}
	.tabs :global(svg) {
		width: 11px;
		height: 11px;
		stroke-width: 2.2;
	}
	.flip :global(svg) {
		transform: scaleX(-1);
	}
	@media (pointer: coarse) {
		span button {
			min-width: 34px;
		}
	}
</style>
