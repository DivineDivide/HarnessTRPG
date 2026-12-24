<script lang="ts">
	import { plainName } from 'engine/markdown';
	import { valueOf } from '../../../worker/fields';
	import { FIRST } from '../../../worker/kinds/clock';
	import Icon from '../../Icon.svelte';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Reading from './Reading.svelte';
	import { turn } from './turn';

	let { game, thing, field, id }: ValueProps = $props();

	const at = $derived(valueOf(field) as number);
	const clock = $derived(plainName(field.label));
</script>

<span class="clock">
	{#if thing.edit}
		<button
			type="button"
			class="btn"
			aria-label={t('{clock}: Back', { clock })}
			data-tip={t('Back: takes back the turn, and what its rules did')}
			aria-disabled={at <= FIRST}
			onclick={() => turn(game, thing, field, 'back')}
		>
			<Icon name="back" />
		</button>
	{/if}
	<Reading {game} {thing} {field} {id} text={String(at)} {clock} />
	{#if thing.edit}
		<button
			type="button"
			class="btn"
			aria-label={t('{clock}: Next', { clock })}
			onclick={() => turn(game, thing, field, 'next')}
		>
			{t('Next')}
		</button>
	{/if}
</span>

<style>
	/* One box, so that a narrow pane never parts Next from the reading. */
	.clock {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
	}
	.btn:first-child:not(:last-child) {
		width: var(--hit);
		padding: 0;
	}
	.btn :global(svg) {
		width: 14px;
		height: 14px;
	}
	.btn[aria-disabled='true'],
	.btn[aria-disabled='true']:hover {
		border-color: var(--hair);
		background: none;
		color: var(--muted);
		cursor: default;
	}
</style>
