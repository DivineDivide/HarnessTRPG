<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../Icon.svelte';
	import { parts } from './parts.svelte';

	/** A part of the detail that folds to one line, which says the most of what is in it. */
	let {
		id,
		title,
		must = false,
		adds,
		glance,
		children
	}: {
		id: string;
		title: string;
		/** Open whatever this person chose, since something in it waits for them. */
		must?: boolean;
		/** What the + beside it opens, if it has one. */
		adds?: { does: string; form: Snippet; first?: boolean };
		glance?: Snippet;
		children: Snippet;
	} = $props();

	const uid = $props.id();
	const open = $derived(must || parts.open(id));
	/** With nothing there yet, what adds the first is all there is to see. */
	const adding = $derived(!!adds && (adds.first || parts.open(`${id}+`)));

	function add() {
		parts.turn(`${id}+`, !(open && adding));
		parts.turn(id, true);
	}
</script>

<div class="part">
	<h3>
		<button
			class="fold"
			class:open
			aria-expanded={open}
			aria-controls={uid}
			onclick={() => parts.turn(id, !open)}
		>
			<Icon name="fold" />
			<span class="title">{title}</span>
			{#if glance && !open}<span class="glance">{@render glance()}</span>{/if}
		</button>
		{#if adds && !adds.first}
			<button
				class="quiet"
				aria-label={adds.does}
				data-tip={adds.does}
				aria-expanded={open && adding}
				onclick={add}
			>
				<Icon name={open && adding ? 'minus' : 'plus'} />
			</button>
		{/if}
	</h3>
	<div id={uid} class="in" hidden={!open}>
		{#if open}
			{@render children()}
			{#if adding}{@render adds!.form()}{/if}
		{/if}
	</div>
</div>

<style>
	h3 {
		display: flex;
		align-items: center;
		margin: 14px 0 0;
		padding: 0;
	}
	.fold {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: var(--hit);
		color: inherit;
		font: inherit;
		text-align: left;
	}
	.fold > :global(svg) {
		flex: none;
		width: 10px;
		height: 10px;
		stroke-width: 2.4;
		transition: transform 0.12s;
	}
	.open > :global(svg) {
		transform: rotate(90deg);
	}
	.title {
		flex: none;
	}
	.glance {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
		min-width: 0;
		overflow: hidden;
		color: var(--muted);
		font: var(--size) / 1.4 var(--text);
		white-space: nowrap;
	}
	.glance :global(svg) {
		flex: none;
		width: 15px;
		height: 15px;
	}
	.quiet :global(svg) {
		width: 14px;
		height: 14px;
		stroke-width: 2.2;
	}
	.in {
		padding-top: 6px;
	}
	@media (hover: hover) {
		.fold:hover {
			background: var(--soft);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.fold > :global(svg) {
			transition: none;
		}
	}
</style>
