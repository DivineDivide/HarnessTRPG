<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import Clocks from './Clocks.svelte';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import { t } from './text';
	import ThingButton from './ThingButton.svelte';

	let { game }: { game: Game } = $props();

	const rows = $derived.by(() => {
		const out: { thing: ViewThing; depth: number; holds: boolean }[] = [];
		const walk = (thing: ViewThing, depth: number) => {
			const holds = game.holds(thing.id);
			out.push({ thing, depth, holds: holds.length > 0 });
			if (!game.desk.folded[thing.id]) for (const x of holds) walk(x, depth + 1);
		};
		const room = game.things.get(game.conn.view!.room);
		if (room) walk(room, 0);
		return out;
	});
</script>

<Clocks {game} />
<div class="tree">
	{#each rows as { thing, depth, holds } (thing.id)}
		{@const folded = game.desk.folded[thing.id]}
		<div class="row" class:open={game.desk.win(thing.id)} class:root={!depth} style:--depth={depth}>
			{#if holds}
				<button
					class="fold"
					class:folded
					aria-label={folded
						? t('Unfold {thing}', { thing: thing.name })
						: t('Fold {thing}', { thing: thing.name })}
					aria-expanded={!folded}
					onclick={() => (game.desk.folded[thing.id] = !folded)}
				>
					<Icon name="fold" />
				</button>
			{:else}
				<span class="fold"></span>
			{/if}
			<ThingButton {game} {thing} look="row" />
			{#each game.together.at(thing.id) as { person } (person)}
				{@const name = t('{name} has it open', { name: game.nameOf(person) })}
				<span
					class="dot"
					role="img"
					aria-label={name}
					data-tip={name}
					style:background={game.together.tint(person)}
				></span>
			{/each}
		</div>
	{/each}
</div>

<style>
	.tree {
		flex: 1;
		padding: 8px 8px 8px 4px;
		overflow: auto;
	}
	.row {
		display: flex;
		align-items: center;
	}
	/* One faint line down for each layer a thing is in. */
	.row::before {
		flex: none;
		align-self: stretch;
		width: calc(var(--depth) * 14px);
		background: repeating-linear-gradient(
			90deg,
			transparent 0 10px,
			var(--hair) 10px 11px,
			transparent 11px 14px
		);
		content: '';
	}
	.dot {
		flex: none;
		width: 9px;
		height: 9px;
		margin-right: 4px;
		border-radius: var(--face-corner);
	}
	.open {
		font-weight: 700;
	}
	.root :global(.name) {
		font: var(--names-style) 700 18px/1.2 var(--names);
	}
	.fold {
		display: grid;
		flex: none;
		place-items: center;
		width: 20px;
		min-height: calc(var(--hit) - 2px);
		color: var(--muted);
	}
	button.fold:hover {
		color: var(--ink);
	}
	.fold :global(svg) {
		width: 10px;
		height: 10px;
		stroke-width: 2.4;
		transform: rotate(90deg);
		transition: transform 0.12s;
	}
	.folded :global(svg) {
		transform: none;
	}
</style>
