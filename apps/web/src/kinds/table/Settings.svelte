<script lang="ts">
	import { plainName } from 'engine/markdown';
	import { COLUMN_NAME } from '../../../worker/kinds';
	import { COLUMN_KINDS, READY, type ColumnKind } from '../../../worker/kinds/table';
	import Icon from '../../Icon.svelte';
	import Select from '../../Select.svelte';
	import type { SettingsProps } from '../../settings';
	import { READY_TABLES } from '../../sheet/kinds';
	import { t } from '../../text';
	import CardLayout from './CardLayout.svelte';
	import ColumnRow from './ColumnRow.svelte';
	import { columnsOf, rowsOf } from './table';
	import { sourceChoices } from './sources';

	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
	const at = $derived({ id: thing.id, field: field.id });
	const columns = $derived(columnsOf(field));
	const label = $derived(plainName(field.label));

	let name = $state('');
	let kind = $state<ColumnKind>('text');
	/** The column whose settings are open. */
	let open = $state('');

	function add(e: SubmitEvent) {
		e.preventDefault();
		game.send({ t: 'addColumn', ...at, name: name.trim() || t(COLUMN_NAME(kind)), kind });
		name = '';
	}
</script>

{#if !rowsOf(field).length && columns.length < 2}
	<div class="line">
		<span>{t('Ready-made')}</span>
		<span class="buttons">
			{#each READY_TABLES as ready (ready)}
				<button
					type="button"
					class="btn"
					onclick={() =>
						game.send({
							t: 'readyTable',
							...at,
							ready,
							names: READY[ready]().map((c) => t(c.name))
						})}
				>
					{t(ready)}
				</button>
			{/each}
		</span>
	</div>
{/if}

<h4>{t('Columns')}</h4>
<ul>
	{#each columns as c, i (c.id)}
		<ColumnRow
			{game}
			{thing}
			{field}
			column={c}
			at={(field.columns ?? []).findIndex((x) => x.id === c.id)}
			first={i === 0}
			last={i === columns.length - 1}
			open={open === c.id}
			toggle={() => (open = open === c.id ? '' : c.id)}
		/>
	{/each}
</ul>
<form onsubmit={add}>
	<input
		bind:value={name}
		aria-label={t('New column in {field}', { field: label })}
		placeholder={t('New column')}
		autocomplete="off"
	/>
	<span class="kind">
		<Select
			id="{uid}-kind"
			value={kind}
			options={COLUMN_KINDS.map((k) => ({ value: k, label: t(COLUMN_NAME(k)) }))}
			onpick={(to) => (kind = to as ColumnKind)}
		/>
	</span>
	<button class="quiet" aria-label={t('Add the column')}><Icon name="plus" /></button>
</form>

<div class="line">
	<label for="{uid}-from">{t('Rows from')}</label>
	<Select
		id="{uid}-from"
		value={field.from ?? ''}
		options={sourceChoices(game, thing, field, field.from)}
		onpick={(from) => game.send({ t: 'drawFrom', ...at, from })}
	/>
</div>
<div class="buttons">
	<button
		type="button"
		class="btn"
		aria-pressed={!!field.cards}
		onclick={() => game.send({ t: 'cards', ...at, on: !field.cards })}
	>
		{t('Cards')}
	</button>
	<button
		type="button"
		class="btn"
		aria-pressed={!!field.pages}
		data-tip={t('Shows the rows that fit, and flips to the next.')}
		onclick={() => game.send({ t: 'pages', ...at, on: !field.pages })}
	>
		{t('Flip pages')}
	</button>
</div>
{#if field.cards}<CardLayout {game} {thing} {field} />{/if}

<style>
	h4 {
		margin: 6px 0 2px;
		color: var(--muted);
		font: inherit;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	form {
		display: flex;
		align-items: start;
		gap: 6px;
		margin-bottom: 8px;
	}
	form input,
	.kind {
		flex: 1 1 0;
		min-width: 0;
	}
	.buttons {
		margin-top: 8px;
	}
	.btn[aria-pressed='true'] {
		background: var(--ink);
		color: var(--paper);
	}
</style>
