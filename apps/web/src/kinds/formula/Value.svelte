<script lang="ts">
	import { valueOf } from '../../../worker/fields';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';

	let { field, id }: ValueProps = $props();
	const text = $derived(valueOf(field) as string);
	/** Short enough for the column that typed numbers stand in. */
	const number = $derived(/^-?[\d.]{1,6}$/.test(text));
	let open = $state(false);
</script>

{#if field.why}
	<!-- The reason comes on hover, and for a finger on a press. -->
	<button
		{id}
		class="error"
		aria-expanded={open}
		data-tip={open ? undefined : t(field.why)}
		onclick={() => (open = !open)}
	>
		{text}
	</button>
	{#if open}<p class="muted">{t(field.why)}</p>{/if}
{:else}
	<Shown {id} {text} {number} />
{/if}

<style>
	/* Where a number would stand, so that nothing moves as one comes back. */
	button {
		flex: none;
		min-width: 58px;
		min-height: var(--hit);
		padding: 3px 6px;
		font-weight: 600;
		text-align: right;
	}
	p {
		flex-basis: 100%;
		margin-bottom: 6px;
	}
</style>
