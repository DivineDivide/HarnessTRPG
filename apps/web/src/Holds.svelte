<script lang="ts">
	import { fieldOf } from '../worker/fields';
	import type { ViewThing } from '../worker/protocol';
	import type { Game } from './game.svelte';
	import Press from './rules/Press.svelte';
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
	let grid = $state<HTMLElement>();
	/** The icon that the keyboard moves. */
	let moving = '';

	function step(x: ViewThing, by: -1 | 1) {
		const at = rest.indexOf(x);
		if (!rest[at + by]) return;
		moving = x.id;
		const before = rest[by < 0 ? at - 1 : at + 2]?.id ?? null;
		game.send({ t: 'move', id: x.id, to: thing.id, before });
	}
	// An icon that is put elsewhere in the page loses the keyboard.
	$effect(() => {
		void rest;
		const icon = moving && grid?.querySelector<HTMLElement>(`[data-drop="${moving}"]`);
		if (icon && document.activeElement === document.body) icon.focus({ preventScroll: true });
	});
	const dice = (move: ViewThing) => String(fieldOf(move, 'Dice')?.value ?? '');
</script>

{#each moves as move (move.id)}
	<div class="move">
		<ThingButton {game} thing={move} look="row" />
		<span class="muted">{dice(move)}</span>
		<Press {game} thing={move} name={move.name} lines="brief" />
	</div>
{/each}
{#if rest.length}
	<div class="grid" data-order={thing.id} bind:this={grid}>
		{#each rest as x (x.id)}
			<ThingButton {game} thing={x} look="icon" onstep={(by) => step(x, by)} />
		{/each}
	</div>
{/if}

<style>
	.move {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 8px;
		padding: 4px 0;
		border-bottom: 1px solid var(--hair);
	}
	.move > span {
		overflow-wrap: anywhere;
		text-align: right;
	}
	/* In line with the Move's name. */
	.move > :global(ul) {
		margin-top: -6px;
		padding-left: 28px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
		gap: 4px;
		margin-top: 6px;
	}
</style>
