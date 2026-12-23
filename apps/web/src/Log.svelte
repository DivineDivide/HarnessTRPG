<script lang="ts">
	import type { Game } from './game.svelte';
	import Rolled from './Rolled.svelte';

	let { game }: { game: Game } = $props();

	let text = $state('');
	const newest = $derived([...game.conn.log].reverse());
	const time = (at: number) =>
		new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

	function roll(e: SubmitEvent) {
		e.preventDefault();
		if (!text.trim()) return;
		game.send({ t: 'roll', text, from: game.selected?.inside ? game.selected.id : undefined });
		text = '';
	}
</script>

<section>
	<form onsubmit={roll}>
		<input
			aria-label="Dice to roll"
			placeholder="2d6+3 or .ra 60"
			data-tip=".r rolls. .ra checks a number, or a field of the selected thing. .rh stays between you and the GM."
			autocomplete="off"
			bind:value={text}
		/>
		<button class="btn main">Roll</button>
	</form>
	<ol role="log" aria-label="Log">
		{#each newest as e (e.id)}
			<li class:roll={e.roll}>
				<time class="muted">{time(e.at)}</time>
				<div>
					{#if e.roll}<Rolled entry={e} />{:else}{e.who}: {e.text}{/if}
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
		border-top: 1px solid var(--ink);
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
