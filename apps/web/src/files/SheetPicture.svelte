<script lang="ts">
	import { bounds } from 'engine/layout';
	import type { ViewThing } from '../../worker/protocol';
	import { laidOut } from '../../worker/spots';
	import type { Game } from '../game.svelte';
	import { tablesFor } from '../kinds/text/lists';
	import { itemsOf } from '../sheet/items';
	import Drawn from './Drawn.svelte';
	import Held from './Held.svelte';

	/** A whole sheet to be drawn: every tab one under the other. `picture.ts` settles its boxes. */
	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const tables = $derived(tablesFor(() => game.tables, thing.id));
	const sheet = $derived(laidOut({ ...thing, fields: thing.fields.filter((f) => !f.off) }));
	const all = $derived(itemsOf(sheet, game.holds(thing.id)));
	const frame = $derived(bounds(all.placed.map((i) => i.box)));
	const tabs = $derived(
		sheet
			.tabs!.map((tab) => ({ ...tab, items: all.placed.filter((i) => i.tab === tab.id) }))
			.filter((tab) => tab.items.length)
	);
	/** Fields that only shape a map, or a picture that is none. */
	const rest = $derived(all.fields.filter((f) => f.kind !== 'image' || f.value));
</script>

<article style:width="{Math.max(320, frame.w)}px">
	<h1>{thing.name}</h1>
	{#each tabs as tab (tab.id)}
		{#if tabs.length > 1}<h2>{tab.name}</h2>{/if}
		<div class="tab" data-tab={tab.id}>
			{#each tab.items as { id, box, field, thing: held } (id)}
				<div
					class="box"
					data-id={id}
					data-box={JSON.stringify(box)}
					style:left="{box.x - frame.x}px"
					style:width="{box.w}px"
					style:min-height="{box.h}px"
				>
					{#if field}
						<Drawn {field} {tables} {box} />
					{:else if held}
						<Held {game} thing={held} />
					{/if}
				</div>
			{/each}
		</div>
	{/each}
	{#if rest.length || all.things.length}
		<div class="rest">
			{#each rest as field (field.id)}<Drawn {field} {tables} />{/each}
			{#each all.things as held (held.id)}<Held {game} thing={held} />{/each}
		</div>
	{/if}
</article>

<style>
	article {
		box-sizing: content-box;
		padding: 20px 24px 24px;
		background: var(--paper);
		color: var(--ink);
	}
	h1 {
		margin-bottom: 12px;
		font-size: 34px;
		overflow-wrap: anywhere;
	}
	h2 {
		margin: 20px 0 10px;
		border-bottom: 1px solid var(--rule);
		font-size: 22px;
	}
	.tab {
		position: relative;
	}
	.box {
		position: absolute;
		padding: 4px 8px;
		border: 1px solid var(--hair);
	}
	.rest {
		display: grid;
		gap: 10px;
		margin-top: 20px;
		padding-top: 12px;
		border-top: 1px solid var(--rule);
	}
</style>
