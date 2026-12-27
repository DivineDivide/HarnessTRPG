<script lang="ts">
	import { fieldOf } from '../../worker/fields';
	import type { ViewThing } from '../../worker/protocol';
	import FieldRow from '../FieldRow.svelte';
	import type { Game } from '../game.svelte';
	import Holds from '../Holds.svelte';
	import Press from '../rules/Press.svelte';
	import { t } from '../text';
	import ThingButton from '../ThingButton.svelte';
	import type { Item } from './items';

	/** What stands on `sheet` in one place: a field, or a held thing, open. */
	let { game, sheet, item }: { game: Game; sheet: ViewThing; item: Item } = $props();

	const field = $derived(item.field);
	const held = $derived(item.thing);
	const picture = $derived(field?.label.toLowerCase() === 'picture' && sheet.picture);
	const text = $derived(held?.kind === 'note' ? fieldOf(held, 'Text') : undefined);
</script>

{#if picture}
	<img src={picture} alt={sheet.name} draggable="false" referrerpolicy="no-referrer" />
{:else if field?.kind === 'resource' && field.bar !== false}
	<div class="gauge" class:named={!field.hideLabel}>
		<FieldRow {game} thing={sheet} {field} bare={field.hideLabel} />
	</div>
{:else if field}
	<FieldRow {game} thing={sheet} {field} bare={field.hideLabel} />
{:else if held?.kind === 'move'}
	<div class="press"><Press {game} thing={held} name={held.name} text={held.name} /></div>
{:else if held}
	<div class="held" class:over={game.carried?.over === held.id} data-drop={held.id}>
		<div class="title"><ThingButton {game} thing={held} look="row" /></div>
		{#if !held.inside}
			<p class="muted">{t("You can't look inside.")}</p>
		{:else}
			{#if held.picture}
				<img src={held.picture} alt="" draggable="false" referrerpolicy="no-referrer" />
			{/if}
			{#if text}
				<div class="text"><FieldRow {game} thing={held} field={text} bare /></div>
			{/if}
			<Holds {game} thing={held} />
		{/if}
	</div>
{/if}

<style>
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	/*
	 * In a box, `1lh` of this container is the height a number needs with its bar below it. Only a
	 * unit can bring that into a container query, and the number's own part asks for it there.
	 */
	@container (min-height: 0) {
		.gauge {
			--name: 0px;
			--below: 19px;
			container: gauge / size;
			position: absolute;
			inset: 0;
			padding-block: inherit;
			overflow: auto;
			scrollbar-width: inherit;
			line-height: calc(var(--name) + var(--hit) + var(--below));
		}
		.named {
			--name: 1.4em;
		}
		/* The padding beside it is its own: a box hides − and + by the width of this container. */
		.gauge > :global(*) {
			margin: 0;
			padding-inline: 10px;
			line-height: 1.4;
		}
	}
	@container (max-width: 130px) {
		.gauge > :global(*) {
			padding-inline: 6px;
		}
	}
	@media (pointer: coarse) {
		.gauge {
			--below: 26px;
		}
	}
	.press {
		height: 100%;
	}
	.press > :global(.btn) {
		width: 100%;
		height: 100%;
		text-align: center;
	}
	.held {
		min-height: 100%;
	}
	.held > img {
		height: auto;
	}
	.over {
		box-shadow: inset 0 0 0 2px var(--red);
	}
	.title {
		display: flex;
		margin: -4px -6px 4px;
		border-bottom: 1px solid var(--hair);
		font: var(--names-style) 700 16px/1.2 var(--names);
	}
	.text {
		padding-top: 2px;
	}
	/* As tall as what is written, since here the box scrolls. */
	.held .text :global(textarea) {
		min-height: 0;
	}
</style>
