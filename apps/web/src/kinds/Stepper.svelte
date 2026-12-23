<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../Icon.svelte';
	import { t } from '../text';
	import type { Typed } from './typed.svelte';
	import TypedInput from './TypedInput.svelte';

	let {
		typed,
		id,
		name,
		tip,
		children
	}: {
		typed: Typed;
		id: string;
		/** What it counts, for whoever hears the buttons read out. */
		name: string;
		tip?: string;
		/** Stands between the number and its +. */
		children?: Snippet;
	} = $props();
</script>

<!-- One box, so that a narrow pane never parts the + from the −. -->
<span class="stepper">
	<button
		type="button"
		aria-label={t('{field}, one less', { field: name })}
		onclick={() => typed.step(-1)}
	>
		<Icon name="minus" />
	</button>
	<TypedInput {typed} {id} number {tip} />
	{@render children?.()}
	<button
		type="button"
		aria-label={t('{field}, one more', { field: name })}
		onclick={() => typed.step(1)}
	>
		<Icon name="plus" />
	</button>
</span>

<style>
	.stepper {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
	}
	button {
		display: grid;
		flex: none;
		place-items: center;
		width: calc(var(--hit) - 6px);
		height: calc(var(--hit) - 6px);
		border: var(--btn-edge);
	}
	@media (hover: hover) {
		button:hover {
			background: var(--ink);
			color: var(--paper);
		}
	}
	button :global(svg) {
		width: 12px;
		height: 12px;
		stroke-width: 2.5;
	}
</style>
