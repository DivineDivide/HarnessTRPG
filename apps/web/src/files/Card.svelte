<script lang="ts">
	import type { SystemField, SystemThing } from '../../worker/system';
	import Icon from '../Icon.svelte';
	import { fieldLabel, t } from '../text';
	import type { Bag } from './bag';
	import { brief } from './brief';

	/** An Excel card as the character it becomes, its formulas beside what Excel made of them. */
	let { card, thing }: { card: NonNullable<Bag['card']>; thing: SystemThing } = $props();

	const fields = $derived((thing.fields ?? []) as SystemField[]);
	/** Those that differ first, since they are what someone has to look at. */
	const checks = $derived(
		[...card.checks].sort((a, b) => Number(a.ok !== false) - Number(b.ok !== false))
	);
	const wrong = $derived(checks.filter((c) => c.ok === false).length);
	const many = $derived(new Set([...card.checks, ...card.left].map((c) => c.sheet)).size > 1);
	const at = (c: { sheet: string; at: string }) => (many ? `${c.sheet}!${c.at}` : c.at);
	const cells = $derived(card.left.map(at).join(', '));
</script>

<h3>{t('Its fields')}</h3>
{#each thing.tabs ?? [] as tab (tab.id)}
	{@const on = fields.filter((f) => f.tab === tab.id)}
	{#if on.length}
		{#if (thing.tabs?.length ?? 0) > 1}<h4>{tab.name}</h4>{/if}
		<dl>
			{#each on as f (f.id)}
				<div>
					<dt>{fieldLabel(f)}</dt>
					<dd>{f.kind === 'formula' ? t('worked out') : brief(f)}</dd>
				</div>
			{/each}
		</dl>
	{/if}
{/each}

{#if checks.length}
	<h3>
		{wrong
			? t('{n} of {all} formulas differ from Excel', { n: wrong, all: checks.length })
			: t('Its formulas, as in Excel')}
	</h3>
	<div class="wide">
		<table>
			<thead>
				<tr>
					<th>{t('Cell')}</th>
					<th>{t('Formula')}</th>
					<th>{t('Here')}</th>
					<th>{t('Excel')}</th>
				</tr>
			</thead>
			<tbody>
				{#each checks as c, i (i)}
					<tr class:wrong={c.ok === false}>
						<td>{at(c)}</td>
						<td class="formula">{c.formula}</td>
						<td>
							{c.ours}{#if c.ok}<Icon name="check" />{/if}
						</td>
						<td>{c.ok === null ? t('not saved') : c.excel}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

{#if card.left.length}
	<h3>{t('What stays in the workbook')}</h3>
	<p class="cells">
		{card.left.length === 1
			? t('1 cell no field took: {cells}', { cells })
			: t('{n} cells no field took: {cells}', { n: card.left.length, cells })}
	</p>
{/if}

<style>
	h3 {
		margin-top: 16px;
	}
	h4 {
		margin: 8px 0 2px;
	}
	dl {
		columns: 2 180px;
		column-gap: 24px;
		margin: 0;
	}
	dl div {
		display: flex;
		gap: 8px;
		padding: 3px 0;
		border-bottom: 1px solid var(--hair);
		break-inside: avoid;
	}
	dt {
		flex: 1 0 40%;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	dd {
		display: -webkit-box;
		margin: 0;
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}
	.wide {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 4px 10px 4px 0;
		border-bottom: 1px solid var(--hair);
		text-align: left;
		vertical-align: top;
	}
	th {
		color: var(--muted);
		font-weight: 400;
	}
	.formula {
		overflow-wrap: anywhere;
	}
	.wrong {
		color: var(--red);
		font-weight: 700;
	}
	td :global(svg) {
		width: 12px;
		height: 12px;
		margin-left: 4px;
	}
	.cells {
		overflow-wrap: anywhere;
	}
</style>
