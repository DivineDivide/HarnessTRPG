<script lang="ts">
	import type { Game } from './game.svelte';
	import Rolled from './Rolled.svelte';
	import { t, told } from './text';

	let { game }: { game: Game } = $props();

	let text = $state('');
	const newest = $derived([...game.conn.log].reverse());
	const time = (at: number) =>
		new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

	function roll(e: SubmitEvent) {
		e.preventDefault();
		if (!text.trim()) return;
		game.ask({ t: 'roll', text, from: game.selected?.inside ? game.selected.id : undefined });
		text = '';
	}
</script>

<section>
	<form onsubmit={roll}>
		<input
			aria-label={t('Dice to roll')}
			placeholder={t('2d6+3 or .ra 60')}
			data-tip={t(
				'.r rolls. .ra checks a number, or a field of the selected thing. .rh stays between you and the GM.'
			)}
			autocomplete="off"
			bind:value={text}
		/>
		<button class="btn main">{t('Roll')}</button>
	</form>
	<ol role="log" aria-label={t('Log')}>
		{#each newest as e (e.n)}
			<li class:roll={e.kind === 'dice'}>
				<time class="muted">{time(e.at)}</time>
				<div>
					{#if e.kind === 'dice'}<Rolled entry={e} />{:else}{t('{who}: ', { who: e.who })}{told(
							e.text
						)}{/if}
				</div>
			</li>
		{/each}
	</ol>
</section>

<style>
	section {
		display: flex;
		flex: 1 1 35%;
		flex-direction: column;
		min-height: 140px;
		border-top: var(--edge);
	}
	form {
		display: flex;
		flex: none;
		gap: 8px;
		padding: 10px 14px;
	}
	ol {
		flex: 1;
		padding: 0 14px;
		overflow: auto;
	}
	li {
		display: flex;
		gap: 10px;
		padding: 5px 0;
		border-top: 1px solid var(--hair);
		overflow-wrap: anywhere;
	}
	time {
		flex: none;
		font-variant-numeric: tabular-nums;
	}
	div {
		flex: 1;
	}
</style>
