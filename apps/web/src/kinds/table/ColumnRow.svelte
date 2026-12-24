<script lang="ts">
	import { COLUMN_NAME } from '../../../worker/kinds';
	import { COLUMN_KINDS, type ColumnKind } from '../../../worker/kinds/table';
	import type { ViewColumn } from '../../../worker/protocol';
	import FormulaBox from '../../formula/FormulaBox.svelte';
	import Icon from '../../Icon.svelte';
	import { drivenBy } from '../../rules/hint';
	import Select from '../../Select.svelte';
	import Rules from '../../settings/Rules.svelte';
	import { t } from '../../text';
	import Choices from '../choice/Settings.svelte';
	import Boxes from '../track/Settings.svelte';
	import { Typed } from '../typed.svelte';
	import TypedInput from '../TypedInput.svelte';
	import { sourceChoices } from './sources';
	import { columnField, columnGame, columnsOf, rowsOf, type Place } from './table';

	let {
		game,
		thing,
		field,
		column,
		at,
		first,
		last,
		open,
		toggle
	}: Place & {
		column: ViewColumn;
		at: number;
		first: boolean;
		last: boolean;
		open: boolean;
		toggle: () => void;
	} = $props();
	const uid = $props.id();

	const through = $derived(columnGame({ game, thing, field }, column.id));
	const as = $derived(columnField(column, rowsOf(field)));
	const on = $derived({ id: thing.id, field: field.id, column: column.id });
	const kinds = $derived(COLUMN_KINDS.map((k) => ({ value: k, label: t(COLUMN_NAME(k)) })));
	const drives = $derived.by(() => {
		const all = drivenBy(game, thing, field, column.id).map((x) => x.label);
		return all.length ? t('It drives {all}.', { all: all.join(', ') }) : '';
	});
	const typed = new Typed(
		() => ({ game: through, thing, field: as }),
		() => column.name,
		undefined,
		'renameField'
	);
	const move = (to: number) => game.send({ t: 'moveColumn', ...on, to });
</script>

<!-- Its name is no value of the field: nobody else is told what is typed here. -->
<li data-field="">
	<div class="row">
		<button
			type="button"
			class="quiet"
			class:open
			aria-expanded={open}
			aria-label={t('Settings of {field}', { field: column.name })}
			onclick={toggle}
		>
			<Icon name="fold" />
		</button>
		<span class="name">
			<label class="unseen" for="{uid}-name">
				{t('Name of column {column}', { column: column.name })}
			</label>
			<TypedInput {typed} id="{uid}-name" />
		</span>
		<button
			type="button"
			class="quiet"
			disabled={first}
			aria-label={t('Move {column} forward', { column: column.name })}
			onclick={() => move(at - 1)}
		>
			<Icon name="forward" />
		</button>
		<button
			type="button"
			class="quiet"
			disabled={last}
			aria-label={t('Move {column} back', { column: column.name })}
			onclick={() => move(at + 1)}
		>
			<Icon name="backward" />
		</button>
		<button
			type="button"
			class="quiet"
			aria-label={t('Remove the column {column}', { column: column.name })}
			onclick={() => game.send({ t: 'removeColumn', ...on })}
		>
			<Icon name="close" />
		</button>
	</div>
	{#if open}
		<div class="more">
			<div class="line">
				<label for="{uid}-kind">{t('Holds')}</label>
				<Select
					id="{uid}-kind"
					value={column.kind}
					options={kinds}
					onpick={(kind) => game.send({ t: 'columnKind', ...on, kind: kind as ColumnKind })}
				/>
			</div>
			{#if column.kind === 'choice'}
				<div class="line">
					<label for="{uid}-from">{t('Choices from')}</label>
					<Select
						id="{uid}-from"
						value={column.from ?? ''}
						options={sourceChoices(game, thing, field, column.from)}
						onpick={(from) => game.send({ t: 'drawFrom', ...on, from })}
					/>
				</div>
				{#if !column.from}<Choices game={through} {thing} field={as} />{/if}
			{:else if column.kind === 'track'}
				<Boxes game={through} {thing} field={as} />
			{:else if column.kind === 'formula'}
				<FormulaBox
					game={through}
					{thing}
					field={as}
					row={columnsOf(field)}
					part="formula"
					label={t('Formula')}
					placeholder={t('=Damage*2')}
				/>
			{/if}
			{#if column.kind === 'button'}
				<p class="muted">
					{drives || t('What it does is a rule of the field or column it changes.')}
				</p>
			{:else}
				<FormulaBox
					game={through}
					{thing}
					field={as}
					row={columnsOf(field)}
					part="showIf"
					label={t('Shown if')}
					placeholder={t('=Known="yes"')}
					wrong={column.offWhy && `${t(column.offWhy)} ${t('It stays hidden meanwhile.')}`}
				/>
				<Rules game={through} {thing} field={as} row={columnsOf(field)} />
			{/if}
		</div>
	{/if}
</li>

<style>
	.row {
		display: flex;
		align-items: center;
	}
	.name {
		display: flex;
		flex: 1;
		min-width: 0;
	}
	.unseen {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.quiet :global(svg) {
		width: 14px;
		height: 14px;
	}
	.open :global(svg) {
		rotate: 90deg;
	}
	.more {
		margin: 2px 0 8px;
		padding-left: 12px;
		border-left: 1px solid var(--hair);
	}
</style>
