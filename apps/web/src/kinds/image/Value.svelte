<script lang="ts">
	import { valueOf } from '../../../worker/fields';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import { Typed } from '../typed.svelte';
	import TypedInput from '../TypedInput.svelte';

	let { game, thing, field, id }: ValueProps = $props();
	const now = $derived(valueOf(field) as string);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => now
	);
</script>

{#if thing.edit}
	<TypedInput {typed} {id} placeholder="https://…" />
{:else}
	<Shown {id} text={now} />
{/if}
