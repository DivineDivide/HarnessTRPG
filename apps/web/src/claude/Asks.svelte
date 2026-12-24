<script lang="ts">
	import { untrack } from 'svelte';
	import { say } from '../../worker/say';
	import type { Game } from '../game.svelte';
	import { t } from '../text';
	import Changes from './Changes.svelte';

	/** What the players' Claudes wait for this GM to agree to, the oldest first. */
	let { game }: { game: Game } = $props();

	const me = $derived(game.me.id);
	const asks = $derived(game.conn.view!.asks);
	const waiting = $derived(game.me.gm ? asks.filter((a) => !a.came) : []);
	const ask = $derived(waiting[0]);
	/** The one put off, which stays small until it is opened or another comes. */
	let later = $state('');
	const small = $derived(ask?.id === later);

	const mine = $derived(asks.find((a) => a.who === me));
	let was = untrack(() => mine && { id: mine.id, came: mine.came });
	$effect(() => {
		const now = mine && { id: mine.id, came: mine.came };
		if (now?.came && was?.id === now.id && !was.came)
			game.tell(
				now.came === 'applied'
					? say('The GM applied what your Claude asked for.')
					: say('The GM turned down what your Claude asked for.')
			);
		was = now;
	});

	const settle = (apply: boolean) => game.ask({ t: 'settle', id: ask.id, apply });
</script>

{#if ask}
	{@const title = t('{name}’s Claude asks', { name: game.nameOf(ask.who) })}
	{#if small}
		<button class="btn small" onclick={() => (later = '')}>{title}</button>
	{:else}
		<section class="ask" aria-label={title}>
			<h3>{title}</h3>
			<Changes {ask} />
			<div class="buttons">
				<button class="btn main" onclick={() => settle(true)}>{t('Apply')}</button>
				<button class="btn" onclick={() => settle(false)}>{t('Turn down')}</button>
				<button class="btn later" onclick={() => (later = ask.id)}>{t('Later')}</button>
			</div>
			{#if waiting.length > 1}
				<p class="muted">{t('{n} more wait after this one', { n: waiting.length - 1 })}</p>
			{/if}
		</section>
	{/if}
{/if}

<style>
	.ask,
	.small {
		position: fixed;
		z-index: 19;
		top: 12px;
		left: 50%;
		transform: translateX(-50%);
	}
	.ask {
		width: min(400px, calc(100vw - 24px));
		padding: 14px 16px;
		border: var(--edge);
		border-radius: var(--corner);
		background: var(--paper);
		box-shadow: var(--window-shadow);
	}
	h3 {
		margin: 0 0 8px;
	}
	.small {
		max-width: calc(100vw - 24px);
	}
	.later {
		margin-left: auto;
	}
	p {
		margin: 10px 0 0;
	}
</style>
