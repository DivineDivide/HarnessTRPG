<script lang="ts">
	import { plainName } from 'engine/markdown';
	import { valueOf } from '../../../worker/fields';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import { Soon } from '../soon.svelte';

	let { game, thing, field, id }: ValueProps = $props();
	const name = $derived(plainName(field.label));
	const boxes = new Soon(
		() => game,
		() => valueOf(field) as boolean[]
	);

	function tick(box: number, on: boolean) {
		game.send({ t: 'tick', id: thing.id, field: field.id, box, on });
		boxes.show(boxes.value.map((was, i) => (i === box ? on : was)));
	}
</script>

<span
	{id}
	class="value"
	role={thing.edit ? 'group' : 'img'}
	aria-label={t('{field}: {n} of {all}', {
		field: name,
		n: boxes.value.filter(Boolean).length,
		all: boxes.value.length
	})}
>
	{#each boxes.value as on, i (i)}
		{#if thing.edit}
			<button
				type="button"
				role="checkbox"
				aria-checked={on}
				aria-label={t('{field}, box {n}', { field: name, n: i + 1 })}
				onclick={() => tick(i, !on)}
			>
				<i class:on></i>
			</button>
		{:else}
			<i class:on></i>
		{/if}
	{/each}
</span>

<style>
	.value {
		display: flex;
		flex: 4 1 0;
		flex-wrap: wrap;
		align-items: center;
		min-height: var(--hit);
		padding: 0 4px;
	}
	button {
		display: grid;
		place-items: center;
		width: calc(var(--hit) - 6px);
		height: calc(var(--hit) - 4px);
	}
	i {
		width: 16px;
		height: 16px;
		border: 1px solid var(--ink);
		border-radius: var(--corner);
		corner-shape: var(--corner-shape);
	}
	.value > i {
		margin: 2px;
	}
	.on {
		background: var(--ink);
		box-shadow: inset 0 0 0 2px var(--paper);
	}
	@media (hover: hover) {
		button:hover i {
			border-color: var(--red);
		}
	}
	@media (pointer: coarse) {
		button i {
			width: 22px;
			height: 22px;
		}
	}
</style>
