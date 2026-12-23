<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import type { Game } from './game.svelte';
	import ThingButton from './ThingButton.svelte';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const all = $derived(game.holds(thing.id));
	const moves = $derived(all.filter((t) => t.kind === 'move'));
	const rest = $derived(all.filter((t) => t.kind !== 'move'));
	const dice = (t: ViewThing) => t.fields.find((f) => f.key === 'Dice')?.value ?? '';
</script>

{#each moves as move (move.id)}
	<div class="move">
		<ThingButton {game} thing={move} look="row" />
		<span class="muted">{dice(move)}</span>
		<button
			class="btn main"
			disabled={!move.use}
			aria-label="Roll {move.name}"
			onclick={() => game.send({ t: 'press', id: move.id })}
		>
			Roll
		</button>
	</div>
{/each}
{#if rest.length}
	<div class="grid">
		{#each rest as t (t.id)}<ThingButton {game} thing={t} look="icon" />{/each}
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
