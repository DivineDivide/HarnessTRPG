<script lang="ts">
	import type { ViewColumn, ViewRow } from '../../../worker/protocol';
	import { t } from '../../text';
	import Choice from '../choice/Value.svelte';
	import Formula from '../formula/Value.svelte';
	import Picture from '../image/Value.svelte';
	import Shown from '../Shown.svelte';
	import Press from '../../rules/Press.svelte';
	import Tags from '../tags/Value.svelte';
	import Track from '../track/Value.svelte';
	import CellInput from './CellInput.svelte';
	import Pick from './Pick.svelte';
	import PointsCell from './PointsCell.svelte';
	import { cellField, cellGame, type Place } from './table';

	let {
		game,
		thing,
		field,
		row,
		column,
		id,
		name
	}: Place & { row: ViewRow; column: ViewColumn; id: string; name: string } = $props();

	const value = $derived(row.cells[column.id]);
	/** One that follows another table's row is that table's to change. */
	const edit = $derived(thing.edit && !row.follows?.includes(column.id));
	const own = $derived({ ...thing, edit });
	const through = $derived(cellGame({ game, thing, field }, row.id, column.id));
	const called = $derived(
		name ? t('{column} of {row}', { column: column.name, row: name }) : column.name
	);
	const as = $derived(cellField(column, row, called));
	const given = $derived({ game: through, thing: own, field: as, id });
</script>

<!-- What is typed under a condition is told to nobody: another may not be shown this cell. -->
<div
	class="cell {column.kind}"
	class:off={row.off?.includes(column.id)}
	class:follows={thing.edit && !edit}
	data-field={column.showIf || row.off ? '' : undefined}
>
	{#if column.kind === 'button'}
		<Press {game} {thing} {id} cell={{ field, row, column }} text={column.name} name={called} />
	{:else if value === undefined && !edit}
		<span {id}></span>
	{:else if column.kind === 'formula'}
		<Formula {...given} />
	{:else if column.kind === 'choice' && column.from && edit}
		<Pick
			{game}
			{thing}
			{field}
			column={column.id}
			{id}
			label={called}
			text={value === undefined ? '' : String(value)}
			onpick={(take) =>
				game.send({
					t: 'pickRow',
					id: thing.id,
					field: field.id,
					row: row.id,
					column: column.id,
					take
				})}
		/>
	{:else if column.kind === 'choice'}
		<Choice {...given} />
	{:else if column.kind === 'tags'}
		<Tags {...given} />
	{:else if column.kind === 'track'}
		<Track {...given} />
	{:else if column.kind === 'resource'}
		<PointsCell {...given} />
	{:else if column.kind === 'image'}
		<Picture {...given} />
	{:else if edit}
		<CellInput {...given} text={value === undefined ? '' : String(value)} />
	{:else}
		<Shown {id} text={String(value)} />
	{/if}
</div>

<style>
	.cell {
		display: flex;
		flex-wrap: wrap;
		align-items: start;
		min-width: 0;
	}
	/* Off the lines above and under its row. */
	.button {
		padding: 3px 0;
	}
	.off {
		opacity: 0.55;
	}
	.follows {
		color: var(--muted);
	}
	.cell :global(img) {
		max-height: 120px;
	}
	/* An answer stands as any other text of its row does. */
	.formula :global(.value) {
		flex: 1 1 0;
		width: auto;
		font: inherit;
		text-align: inherit;
	}
	.number :global(.value) {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
</style>
