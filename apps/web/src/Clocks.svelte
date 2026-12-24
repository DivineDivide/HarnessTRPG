<script lang="ts">
	import FieldRow from './FieldRow.svelte';
	import type { Game } from './game.svelte';

	/** The room's own clocks, above the tree, where the turn is seen whatever window is open. */
	let { game }: { game: Game } = $props();

	const room = $derived(game.things.get(game.conn.view!.room));
	const clocks = $derived(room?.fields.filter((f) => f.kind === 'clock' && !f.off) ?? []);
</script>

{#if room && clocks.length}
	<div class="clocks">
		{#each clocks as f (f.id)}<FieldRow {game} thing={room} field={f} />{/each}
	</div>
{/if}

<style>
	.clocks {
		flex: none;
		max-height: 40%;
		padding: 6px 12px 4px;
		overflow: auto;
		border-bottom: 1px solid var(--hair);
	}
</style>
