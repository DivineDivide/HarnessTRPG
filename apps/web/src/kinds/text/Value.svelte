<script lang="ts">
	import { valueOf } from '../../../worker/fields';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import { Typed } from '../typed.svelte';
	import TypedInput from '../TypedInput.svelte';

	let { game, thing, field, id, bare = false }: ValueProps = $props();
	const now = $derived(valueOf(field) as string);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => now
	);
</script>

{#if !thing.edit && bare}
	<p {id} class="value page">{now}</p>
{:else if !thing.edit}
	<Shown {id} text={now} />
{:else if field.label === 'Text'}
	<textarea
		{id}
		class:page={bare}
		aria-label={field.label}
		bind:value={typed.draft}
		onfocus={typed.begin}
		onblur={typed.commit}></textarea>
{:else}
	<TypedInput {typed} {id} />
{/if}

<style>
	textarea {
		margin-top: 2px;
	}
	.page {
		flex: 1;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		box-shadow: none;
		font-size: 17px;
		line-height: 1.5;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
</style>
