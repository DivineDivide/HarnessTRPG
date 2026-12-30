<script lang="ts">
	import { showable } from 'engine/address';
	import { placed } from 'engine/cards';
	import type { Column, Resource } from 'engine/doc';
	import type { Box } from 'engine/layout';
	import type { Tables } from 'engine/markdown';
	import type { ViewColumn, ViewField, ViewRow } from '../../worker/protocol';
	import Markdown from '../kinds/text/Markdown.svelte';
	import { fieldName } from '../text';

	/** A field as a picture shows it: whole, with nothing to press or scroll. */
	let {
		field,
		tables,
		box
	}: {
		field: ViewField;
		tables: Tables;
		/** Where it stands on its sheet, if it has a place there. */
		box?: Box;
	} = $props();

	/** How high a number with its bar below it is on a sheet, and the name over them. */
	const BOTH = 49;
	const NAME = 21;
	/** The edge and padding of a box there, above and below: less in a narrow one. */
	const around = $derived(box && box.w <= 132 ? 10 : 14);
	/** Where the sheet has no room for both, the bar lies behind the number here too. */
	const behind = $derived(
		field.kind === 'resource' &&
			field.bar !== false &&
			!!box &&
			box.h - around < BOTH + (field.hideLabel ? 0 : NAME)
	);

	const held = $derived(
		field.kind === 'tree' ? field.nodes?.find((n) => n.id === field.value)?.name : field.value
	);
	const rows = $derived(field.kind === 'table' ? (field.value as readonly ViewRow[]) : []);
	const shown = $derived(
		((field.columns ?? []) as ViewColumn[]).filter(
			(c) => c.kind !== 'button' && (!rows.length || rows.some((r) => !r.off?.includes(c.id)))
		)
	);
	/** On a card stand the columns someone put there, or all of them until someone does. */
	const onCard = $derived.by((): ViewColumn[] => {
		const on = placed(shown as Column[]) as ViewColumn[];
		return on.length ? on : shown;
	});
</script>

{#snippet value(kind: string, v: unknown, name: string, bar: boolean)}
	{#if v === undefined || v === ''}
		<span class="none">—</span>
	{:else if kind === 'resource'}
		{@const { cur, max } = v as Resource}
		<span class="number">{cur} / {max}</span>
		{#if bar}
			<span class="bar">
				<i style:width="{Math.min(100, Math.max(0, (cur / (max || 1)) * 100))}%"></i>
			</span>
		{/if}
	{:else if kind === 'track'}
		<span class="track">
			{#each v as boolean[] as on, i (i)}<i class:on></i>{/each}
		</span>
	{:else if kind === 'tags'}
		{@const tags = v as string[]}
		{#each tags as tag, i (i)}<span class="tag">{tag}</span>{:else}<span class="none">
				—
			</span>{/each}
	{:else if kind === 'image'}
		{#if showable(String(v))}<img src={String(v)} alt={name} referrerpolicy="no-referrer" />
		{:else}{v}{/if}
	{:else if kind === 'text'}
		<Markdown text={String(v)} {tables} />
	{:else}
		<span class:number={kind !== 'choice' && kind !== 'tree'}>{v}</span>
	{/if}
{/snippet}

{#snippet cell(r: ViewRow, c: ViewColumn)}
	{#if !r.off?.includes(c.id)}{@render value(c.kind, r.cells[c.id], c.name, !!c.bar)}{/if}
{/snippet}

<div class="drawn" class:behind style:min-height={behind ? `${box!.h - 10}px` : undefined}>
	{#if !field.hideLabel}<div class="label">{fieldName(field)}</div>{/if}
	{#if field.kind !== 'table'}
		{@render value(field.kind, held, fieldName(field), field.bar !== false)}
	{:else if !rows.length}
		<span class="none">—</span>
	{:else if field.cards}
		<div class="cards">
			{#each rows as r (r.id)}
				<div class="card">
					{#each onCard as c (c.id)}
						<div>
							{#if !c.hideLabel}<div class="label">{c.name}</div>{/if}
							{@render cell(r, c)}
						</div>
					{/each}
				</div>
			{/each}
		</div>
	{:else}
		<table>
			<thead>
				<tr>
					{#each shown as c (c.id)}<th>{c.name}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as r (r.id)}
					<tr>
						{#each shown as c (c.id)}<td>{@render cell(r, c)}</td>{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.drawn {
		overflow-wrap: anywhere;
	}
	.label,
	th {
		color: var(--muted);
		font-weight: 400;
	}
	.number {
		font-size: 18px;
		font-weight: 700;
	}
	.none {
		color: var(--muted);
	}
	.bar {
		display: block;
		height: 8px;
		margin-top: 3px;
		border: 1px solid var(--ink);
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--red);
	}
	.behind {
		display: grid;
		align-content: center;
		isolation: isolate;
	}
	.behind .label {
		color: inherit;
	}
	.behind .bar {
		position: absolute;
		z-index: -1;
		inset: 0;
		height: auto;
		margin: 0;
		border: 0;
	}
	.behind .bar i {
		background: color-mix(in srgb, var(--ink) 20%, var(--paper));
		box-shadow: inset 0 -3px var(--ink);
	}
	.track {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.track i {
		width: 16px;
		height: 16px;
		border: 1px solid var(--ink);
	}
	.track .on {
		background: var(--ink);
		box-shadow: inset 0 0 0 2px var(--paper);
	}
	.tag {
		display: inline-block;
		margin: 0 4px 4px 0;
		padding: 0 8px;
		border: var(--tag-edge);
	}
	img {
		display: block;
		max-width: 100%;
	}
	td img {
		max-width: 96px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 3px 8px 3px 0;
		border-bottom: 1px solid var(--hair);
		text-align: left;
		vertical-align: top;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
		gap: 8px;
		margin-top: 4px;
	}
	.card {
		padding: 6px 10px;
		border: 1px solid var(--hair);
	}
</style>
