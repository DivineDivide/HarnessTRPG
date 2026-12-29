<script lang="ts">
	import type { Line } from '../connection.svelte';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { t, told } from '../text';
	import Action from './Action.svelte';
	import Composer from './Composer.svelte';
	import { grouped, KIND_ICON, kindOf, KINDS, type ChatKind } from './lines';
	import Roll from './Roll.svelte';
	import Speaker from './Speaker.svelte';
	import { sentence } from './sentence';

	/** All that was done, said and rolled, the newest at the bottom, and the box to say more. */
	let { game, shown }: { game: Game; shown: boolean } = $props();

	const kinds = Object.keys(KINDS) as ChatKind[];
	const on = $derived(game.desk.kinds);
	const groups = $derived(grouped(game.conn.log.filter((l) => on[kindOf(l)])));

	/** How near its end the list still counts as read to the end. */
	const NEAR = 40;
	let list: HTMLElement;
	let atEnd = true;
	const scrolled = () => {
		if (shown) atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR;
	};
	const toEnd = () => {
		if (atEnd) list.scrollTop = list.scrollHeight;
	};
	$effect(() => {
		if (shown && groups) toEnd();
	});

	/** The names' letters may come after the lines do, and the pane may change its size. */
	function sized(el: HTMLElement) {
		const watch = new ResizeObserver(toEnd);
		watch.observe(el);
		for (const child of el.children) watch.observe(child);
		return () => watch.disconnect();
	}
</script>

{#snippet drawn(l: Line)}
	<div role="group" class={kindOf(l)} class:undone={l.undone} aria-label={sentence(l)}>
		{#if l.kind === 'dice'}
			<Roll {game} line={l} />
		{:else if l.kind === 'chat'}
			<p>{told(l.text)}</p>
		{:else}
			<Action {game} words={l.text} />
		{/if}
		{#if l.undone}<span class="back"><Icon name="undo" /></span>{/if}
	</div>
{/snippet}

<section hidden={!shown} aria-label={t('Chat')}>
	<div class="kinds" role="group" aria-label={t('What to show')}>
		{#each kinds as kind (kind)}
			<button type="button" aria-pressed={on[kind]} onclick={() => (on[kind] = !on[kind])}>
				<Icon name={KIND_ICON[kind]} />{t(KINDS[kind])}
			</button>
		{/each}
	</div>
	<div class="lines" bind:this={list} onscroll={scrolled} {@attach sized}>
		<ol role="log" aria-label={t('Chat')}>
			{#each groups as lines (lines[0].n)}
				<li class:whisper={lines[0].to && !lines[0].roll}>
					<Speaker {game} line={lines[0]} />
					<div class="all">
						{#each lines as l (l.n)}{@render drawn(l)}{/each}
					</div>
				</li>
			{/each}
		</ol>
		{#if !groups.length}
			<p class="none muted">
				{kinds.some((kind) => on[kind]) ? t('Nothing here yet.') : t('Everything is switched off.')}
			</p>
		{/if}
	</div>
	<Composer {game} onsent={() => (atEnd = true)} />
</section>

<style>
	section {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}
	section[hidden] {
		display: none;
	}
	.kinds {
		display: grid;
		flex: none;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
		padding: 8px 14px;
		border-bottom: 1px solid var(--hair);
	}
	.kinds button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: var(--hit);
		border: 1px solid var(--hair);
		border-radius: var(--corner);
		corner-shape: var(--corner-shape);
		color: var(--muted);
		font-size: 13px;
		font-weight: 600;
	}
	.kinds :global(svg) {
		width: 15px;
		height: 15px;
	}
	.kinds [aria-pressed='true'] {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--paper);
	}
	.lines {
		flex: 1;
		min-height: 0;
		padding: 4px 14px 8px;
		overflow: auto;
		overscroll-behavior: contain;
		overflow-wrap: anywhere;
	}
	li {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr);
		gap: 0 9px;
		padding: 7px 0;
	}
	.all {
		grid-column: 2;
	}
	.whisper {
		margin-inline: -8px;
		padding-inline: 8px;
		background: var(--soft);
	}
	.chat p {
		white-space: pre-wrap;
	}
	.dice {
		margin-top: 3px;
		padding: 5px 9px 7px;
		border: 1px solid var(--hair);
		border-radius: var(--corner);
		corner-shape: var(--corner-shape);
	}
	.undone {
		position: relative;
		padding-right: 26px;
		color: var(--muted);
		text-decoration: line-through;
	}
	/* A button starts from no line, so it needs its own. */
	.undone :global(button) {
		text-decoration: line-through;
	}
	.undone :global(svg) {
		opacity: 0.55;
	}
	.back {
		position: absolute;
		top: 4px;
		right: 5px;
	}
	.back :global(svg) {
		width: 14px;
		height: 14px;
	}
	.none {
		padding: 20px 0;
		text-align: center;
	}
</style>
