<script module lang="ts">
	export const wide = true;
</script>

<script lang="ts">
	import { fullness } from 'engine/bar';
	import { valueOf, type Resource } from '../../../worker/fields';
	import Icon from '../../Icon.svelte';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import { Typed, willBe } from '../typed.svelte';
	import TypedInput from '../TypedInput.svelte';

	let { game, thing, field, id }: ValueProps = $props();
	const { cur, max } = $derived(valueOf(field) as Resource);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => String(cur),
		willBe
	);
</script>

{#if thing.edit}
	<button
		class="step"
		aria-label={t('{field}, one less', { field: field.label })}
		onclick={() => typed.step(-1)}
	>
		<Icon name="minus" />
	</button>
	<TypedInput
		{typed}
		{id}
		number
		tip={t('7 sets it. −7 or +7 changes it. 7/10 makes it 7 of 10.')}
	/>
{:else}
	<Shown {id} text={String(cur)} number />
{/if}
<span class="muted of">{t('of {max}', { max })}</span>
{#if thing.edit}
	<button
		class="step"
		aria-label={t('{field}, one more', { field: field.label })}
		onclick={() => typed.step(1)}
	>
		<Icon name="plus" />
	</button>
{/if}
<span class="bar">
	<span style:width="{fullness({ cur: Number(typed.draft) || 0, max })}%"></span>
</span>

<style>
	.of {
		flex: none;
	}
	.step {
		display: grid;
		flex: none;
		place-items: center;
		width: calc(var(--hit) - 6px);
		height: calc(var(--hit) - 6px);
		border: 1px solid var(--ink);
	}
	@media (hover: hover) {
		.step:hover {
			background: var(--ink);
			color: var(--paper);
		}
	}
	.step :global(svg) {
		width: 12px;
		height: 12px;
		stroke-width: 2.5;
	}
	.bar {
		flex: none;
		order: 1;
		width: 100%;
		height: 7px;
		margin: 3px 0 6px;
		border: 1px solid var(--ink);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--ink);
		transition: width 0.2s;
	}
	@media (prefers-reduced-motion: reduce) {
		.bar span {
			transition: none;
		}
	}
</style>
