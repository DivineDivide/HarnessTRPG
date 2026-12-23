<script lang="ts">
	import { valueOf } from '../../../worker/fields';
	import Select from '../../Select.svelte';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import { Soon } from '../soon.svelte';

	let { game, thing, field, id }: ValueProps = $props();
	const chosen = new Soon(
		() => game,
		() => valueOf(field) as string
	);
	/** A value its list has lost stays in it, or it would look like another. */
	const options = $derived([...new Set(['', ...(field.options ?? []), chosen.value])]);
	const label = (value: string) =>
		value || (options.length > 1 ? '—' : t('Its list is empty: see its settings'));

	function pick(text: string) {
		game.send({ t: 'field', id: thing.id, field: field.id, text });
		chosen.show(text);
	}
</script>

{#if thing.edit}
	<span class="value">
		<Select
			{id}
			value={chosen.value}
			options={options.map((value) => ({ value, label: label(value) }))}
			onpick={pick}
		/>
	</span>
{:else}
	<Shown {id} text={chosen.value || '—'} />
{/if}

<style>
	.value {
		flex: 4 1 0;
	}
</style>
