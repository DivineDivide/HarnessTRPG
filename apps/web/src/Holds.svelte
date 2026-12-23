<script lang="ts">
	import { fieldOf } from '../worker/fields';
	import type { ViewThing } from '../worker/protocol';
	import type { Game } from './game.svelte';
	import { t } from './text';
	import ThingButton from './ThingButton.svelte';

	let {
		game,
		thing,
		all = game.holds(thing.id)
	}: {
		game: Game;
		thing: ViewThing;
		/** Only these of what it holds. */
		all?: ViewThing[];
	} = $props();

	const moves = $derived(all.filter((x) => x.kind === 'move'));
	const rest = $derived(all.filter((x) => x.kind !== 'move'));
	const dice = (move: ViewThing) => String(fieldOf(move, 'Dice')?.value ?? '');
</script>

{#each moves as move (move.id)}
	<div class="move">
		<ThingButton {game} thing={move} look="row" />
		<span class="muted">{dice(move)}</span>
		<button
			class="btn main"
			disabled={!move.use}
			aria-label={t('Roll {move}', { move: move.name })}
			onclick={() => game.ask({ t: 'press', id: move.id })}
		>
			{t('Roll')}
		</button>
	</div>
{/each}
{#if rest.length}
	<div class="grid">
		{#each rest as x (x.id)}<ThingButton {game} thing={x} look="icon" />{/each}
	</div>
{/if}

<style>
	.move {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 0;
		border-bottom: 1px solid var(--hair);
	}
	.move > span {
		overflow-wrap: anywhere;
		text-align: right;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
		gap: 4px;
		margin-top: 6px;
	}
</style>
