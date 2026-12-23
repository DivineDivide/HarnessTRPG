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
	const other = $derived(game.together.inField(thing.id, field.id));
	const Value = $derived(VALUES[field.kind].default);
	const name = $derived(plainName(field.label));
	let open = $state(untrack(() => fresh));
</script>

<div
	class="field"
	class:wide={VALUES[field.kind].wide}
	class:other
	class:off={field.off}
	data-field="{thing.id}!{field.id}"
	style:--tint={other && game.together.tint(other.person)}
>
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
	{#if other}
		<span class="typing">
			<b>{game.nameOf(other.person)}</b>
			{other.text ?? ''}
		</span>
	{/if}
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
	/* Its condition doesn't hold: here only so that it can be found again. */
	.off {
		opacity: 0.55;
	}
	.other {
		outline: 2px solid var(--tint);
		outline-offset: 2px;
	}
	/* What someone else is typing. Over what is below, so that nothing moves as they come and go. */
	.typing {
		position: absolute;
		z-index: 1;
		top: calc(100% + 2px);
		left: -2px;
		max-width: 100%;
		padding-right: 5px;
		background: var(--paper);
		box-shadow: 0 0 0 1px var(--tint);
		max-height: 7em;
		overflow: hidden;
		color: var(--muted);
		font-size: 13px;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.typing b {
		padding: 0 5px;
		background: var(--tint);
		color: #fff;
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
