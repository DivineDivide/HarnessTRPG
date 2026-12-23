<script lang="ts">
	import { markdownName, plainName } from 'engine/markdown';
	import { untrack } from 'svelte';
	import type { ViewField, ViewThing } from '../worker/protocol';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import { VALUES } from './kinds';
	import { PARTS } from './settings';
	import { t } from './text';

	let {
		game,
		thing,
		field,
		full = false,
		bare = false,
		fresh = false
	}: {
		game: Game;
		thing: ViewThing;
		field: ViewField;
		/** In the detail, where a field is also set up and removed. */
		full?: boolean;
		/** Only its value, as on a note's own page. */
		bare?: boolean;
		/** Just added here, so its settings start open. */
		fresh?: boolean;
	} = $props();

	const uid = $props.id();
	const Value = $derived(VALUES[field.kind].default);
	const name = $derived(plainName(field.label));
	let open = $state(untrack(() => fresh));
</script>

<div class="field" class:wide={VALUES[field.kind].wide}>
	{#if !bare}
		<label for={uid}>
			{#if full && thing.edit}
				<button
					class="set"
					aria-expanded={open}
					aria-label={t('Settings of {field}', { field: name })}
					onclick={() => (open = !open)}
				>
					{@html markdownName(field.label)}
				</button>
			{:else}
				{@html markdownName(field.label)}
			{/if}
		</label>
	{/if}
	{#key field.kind}<Value {game} {thing} {field} id={uid} {bare} />{/key}
	{#if full && thing.edit}
		<button
			class="x quiet"
			aria-label={t('Remove {field}', { field: name })}
			onclick={() => game.send({ t: 'removeField', id: thing.id, field: field.id })}
		>
			<Icon name="close" />
		</button>
	{/if}
</div>
{#if open && thing.edit}
	<div class="settings">
		{#each PARTS as Part (Part)}<Part {game} {thing} {field} />{/each}
	</div>
{/if}

<style>
	.field {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: start;
		gap: 0 6px;
		min-height: var(--hit);
		margin-bottom: 2px;
	}
	label {
		flex: 1 0 80px;
		/* On the first line of a value many lines tall. */
		padding: calc((var(--hit) - 1lh) / 2) 0;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.set {
		color: inherit;
		text-align: left;
		text-decoration: underline dotted 1px;
		text-underline-offset: 3px;
	}
	.set[aria-expanded='true'] {
		color: var(--ink);
	}
	.settings {
		margin: 2px 0 10px;
		padding: 8px 10px;
		background: var(--soft);
	}
	/* In the pane's margin, so that the values stay in line. */
	.x {
		position: absolute;
		top: 0;
		right: -14px;
		min-width: 14px;
		opacity: 0;
	}
	.field:hover .x,
	.x:focus-visible {
		opacity: 1;
	}
	.x :global(svg) {
		width: 10px;
		height: 10px;
	}
	@media (pointer: coarse) {
		.x {
			position: static;
			min-width: 28px;
			opacity: 1;
		}
	}
</style>
