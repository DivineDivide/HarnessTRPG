<script lang="ts">
	import { valueOf } from '../../../worker/fields';
	import { fieldName, t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import Stepper from '../Stepper.svelte';
	import { Typed, willBe } from '../typed.svelte';

	let { game, thing, field, id }: ValueProps = $props();
	const now = $derived(String(valueOf(field)));
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => now,
		willBe
	);
</script>

{#if thing.edit}
	<Stepper
		{typed}
		{id}
		name={fieldName(field)}
		tip={t('7 sets it. −7 or +7 changes it. 7/10 makes it 7 of 10.')}
	/>
{:else}
	<Shown {id} text={now} number />
{/if}
