<script module lang="ts">
	export const wide = true;
</script>

<script lang="ts">
	import { frame, labelled, placed } from 'engine/cards';
	import type { Column } from 'engine/doc';
	import { pageStarts } from 'engine/pages';
	import { plainName } from 'engine/markdown';
	import { tick, untrack } from 'svelte';
	import type { ViewColumn, ViewRow } from '../../../worker/protocol';
	import Icon from '../../Icon.svelte';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Cell from './Cell.svelte';
	import Handle from './Handle.svelte';
	import Pick from './Pick.svelte';
	import { columnsOf, leastOf, nameOf, rowName, rowsOf } from './table';

	let { game, thing, field, id }: ValueProps = $props();

	/** Beside its columns, a row has its handle. */
	const HANDLE = 26;
	/** More rows than this are drawn once someone asks for them. */
	const DRAWN = 200;
	/** Less room than this for a page is none: it takes its window's whole height instead. */
	const LOW = 120;

	const columns = $derived(columnsOf(field));
	const rows = $derived(rowsOf(field));
	const edit = $derived(thing.edit);
	const label = $derived(plainName(field.label));
	let width = $state(0);
	let drawn = $state(DRAWN);

	const least = $derived(columns.reduce((n, c) => n + leastOf(c), edit ? HANDLE : 0));
	/** How much wider than its least each column is drawn, so that together they fill the table. */
	const share = $derived((width - (edit ? HANDLE : 0)) / (least - (edit ? HANDLE : 0)));
	const onCard = $derived(placed(columns as Column[]));
	const card = $derived(frame(columns as Column[]));
	/** Cards as they were laid out, a grid, or where neither has the room, each row a list. */
	const look = $derived(
		field.cards && onCard.length && (!width || card.w + (edit ? 40 : 16) <= width)
			? 'cards'
			: field.cards || (width && least > width)
				? 'list'
				: 'grid'
	);

	// ---- pages -----------------------------------------------------------------------------
	let view = $state<HTMLElement>();
	let foot = $state<HTMLElement>();
	let starts = $state<number[]>([0]);
	let page = $state(0);
	let measuring = $state(false);
	/** What someone just added shows, on whichever page it is. */
	let adding = false;

	const at = $derived(Math.min(page, starts.length - 1));
	const paged = $derived(!!field.pages && !measuring);
	const first = $derived(paged ? starts[at] : 0);
	const shown = $derived(rows.slice(first, paged ? starts[at + 1] : drawn));

	const rowBoxes = () => [...(view?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];

	/** The height its rows can have where it stands, in the sheet's own px whatever the zoom. */
	function roomFor(el: HTMLElement): number {
		let box = el.parentElement;
		while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
		if (!box) return innerHeight / 2;
		const zoom = el.getBoundingClientRect().width / el.offsetWidth || 1;
		const top = (rowBoxes()[0] ?? el).getBoundingClientRect().top - box.getBoundingClientRect().top;
		const above = top / zoom + box.scrollTop;
		const under = (foot?.offsetHeight ?? 0) + parseFloat(getComputedStyle(box).paddingBottom) + 4;
		const room = box.clientHeight - above - under;
		return room < LOW ? Math.max(LOW, box.clientHeight - under - LOW / 2) : room;
	}

	async function measure() {
		if (!field.pages || !view) return;
		measuring = true;
		await tick();
		if (view) {
			const zoom = view.getBoundingClientRect().width / view.offsetWidth || 1;
			const spans = rowBoxes().map((el) => {
				const { top, bottom } = el.getBoundingClientRect();
				return { top: top / zoom, bottom: bottom / zoom };
			});
			const next = pageStarts(spans, roomFor(view));
			starts = next.length ? next : [0];
			if (adding) page = starts.length - 1;
			else page = Math.min(page, starts.length - 1);
		}
		adding = measuring = false;
	}

	$effect(() => {
		void [rows, columns, width, look, field.pages];
		untrack(() => void measure());
	});
	// A sheet's box is made larger or smaller, and a cell being typed in grows.
	$effect(() => {
		if (!field.pages || !view) return;
		let last = '';
		const watch = new ResizeObserver(() => {
			const now = `${view!.offsetHeight} ${Math.round(roomFor(view!))}`;
			if (now !== last && last) void measure();
			last = now;
		});
		watch.observe(view);
		let box = view.parentElement;
		while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
		if (box) watch.observe(box);
		return () => watch.disconnect();
	});

	function flip(by: number) {
		page = Math.min(starts.length - 1, Math.max(0, at + by));
	}
	function keys(e: KeyboardEvent) {
		const by = { PageDown: 1, PageUp: -1 }[e.key];
		if (!by || !field.pages || starts.length < 2) return;
		e.preventDefault();
		flip(by);
	}

	// ---- rows ------------------------------------------------------------------------------
	/** Where a row being dragged would go: before the one that stands there without it. */
	let drag = $state<{ row: string; to: number } | null>(null);
	/** The row moved by its keys, which keeps the focus wherever it lands. */
	let moved = '';

	function move(row: string, to: number) {
		moved = row;
		game.send({ t: 'moveRow', id: thing.id, field: field.id, row, to });
	}

	$effect(() => {
		void rows;
		if (!moved) return;
		const row = moved;
		void tick().then(() => {
			const handle = view?.querySelector<HTMLElement>(`[data-handle="${CSS.escape(row)}"]`);
			if (handle && document.activeElement !== handle) handle.focus();
			moved = '';
		});
	});

	function dragging(row: ViewRow, e: PointerEvent | null, land: boolean) {
		if (!e) {
			const from = rows.findIndex((r) => r.id === row.id);
			if (land && drag && drag.to !== from) move(row.id, drag.to);
			drag = null;
			return;
		}
		const others = rowBoxes().filter((el) => el.dataset.row !== row.id);
		const before = others.filter((el) => {
			const r = el.getBoundingClientRect();
			if (look !== 'cards') return r.top + r.height / 2 < e.clientY;
			return r.bottom < e.clientY || (r.top < e.clientY && r.left + r.width / 2 < e.clientX);
		});
		const hidden = rows.slice(0, first).filter((r) => r.id !== row.id).length;
		drag = { row: row.id, to: hidden + before.length };
	}
	/** Whether the line that shows where it lands is over this row, or under the last one. */
	const landing = (row: ViewRow) => {
		if (!drag) return '';
		const others = rows.filter((r) => r.id !== drag!.row);
		if (others[drag.to]?.id === row.id) return 'over';
		return drag.to === others.length && others.at(-1)?.id === row.id ? 'under' : '';
	};

	const names = $derived(nameOf(columns));
	/** Whether a new row's name can be typed; otherwise it starts blank. */
	const typable = $derived(
		names && !['formula', 'image', 'track', 'resource'].includes(names.kind)
	);
	let text = $state('');

	function add(e?: SubmitEvent) {
		e?.preventDefault();
		game.send({ t: 'addRow', id: thing.id, field: field.id, text });
		text = '';
		adding = true;
		drawn = Math.max(drawn, rows.length + 1);
	}
	function take(row: string) {
		game.send({ t: 'takeRow', id: thing.id, field: field.id, row });
		adding = true;
		drawn = Math.max(drawn, rows.length + 1);
	}

	/** Its source by name, for whoever may read it. */
	const source = $derived.by(() => {
		const [from, f] = (field.from ?? '').split('!');
		return game.things.get(from)?.fields.find((x) => x.id === f)?.label;
	});
	const cellId = (row: ViewRow, c: ViewColumn) => `${id}-${row.id}-${c.id}`;
	/** A cell this person has no value of looks the same whether it is blank or kept from them. */
	const blank = (row: ViewRow, c: ViewColumn) => !edit && row.cells[c.id] === undefined;
</script>

{#snippet handle(row: ViewRow, i: number)}
	<Handle
		{game}
		{thing}
		{field}
		{row}
		at={first + i}
		all={rows.length}
		id="{id}-{row.id}"
		name={rowName(columns, row)}
		ondrag={(e, land) => dragging(row, e, land)}
		move={(to) => move(row.id, to)}
	/>
{/snippet}
{#snippet cell(row: ViewRow, c: ViewColumn)}
	{#key c.kind}
		<Cell
			{game}
			{thing}
			{field}
			{row}
			column={c}
			id={cellId(row, c)}
			name={c.id === names?.id ? '' : rowName(columns, row)}
		/>
	{/key}
{/snippet}
{#snippet broken(c: ViewColumn)}
	{#if c.offWhy}
		<!-- A button, so that a finger and the keys reach the reason too. -->
		<button
			type="button"
			class="broken"
			aria-label={`${t('Shown if')}: ${t(c.offWhy)}`}
			data-tip={t(c.offWhy)}
			onclick={() => game.tell(c.offWhy!)}
		>
			<Icon name="hidden" />
		</button>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div {id} class="table" bind:clientWidth={width} onkeydown={keys}>
	{#if !columns.length}
		{#if edit}<p class="muted">{t('It has no columns yet. Add one in its settings.')}</p>{/if}
	{:else}
		<div class="view" bind:this={view}>
			{#if look === 'grid'}
				<table aria-label={label}>
					<colgroup>
						{#if edit}<col style:width="{HANDLE}px" />{/if}
						{#each columns as c (c.id)}<col style:width="{leastOf(c) * share}px" />{/each}
					</colgroup>
					<thead>
						<tr>
							{#if edit}<td></td>{/if}
							{#each columns as c (c.id)}
								<th scope="col" class={c.kind}>
									<!-- A button says its own name in every row. -->
									{#if c.kind === 'button'}
										<span class="unseen">{c.name}</span>
									{:else}
										{c.name}{@render broken(c)}
									{/if}
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each shown as row, i (row.id)}
							<tr data-row={row.id} class={landing(row)} class:dragged={drag?.row === row.id}>
								{#if edit}<td>{@render handle(row, i)}</td>{/if}
								{#each columns as c (c.id)}<td>{@render cell(row, c)}</td>{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<ul class={look} aria-label={label}>
					{#each shown as row, i (row.id)}
						<li data-row={row.id} class={landing(row)} class:dragged={drag?.row === row.id}>
							{#if look === 'cards'}
								<div class="card" style:width="{card.w}px" style:height="{card.h}px">
									{#each onCard as c (c.id)}
										{#if !blank(row, c)}
											<div
												class="spot"
												style:left="{c.box.x - card.x}px"
												style:top="{c.box.y - card.y}px"
												style:width="{c.box.w}px"
												style:height="{c.box.h}px"
											>
												{#if labelled(c)}
													<label for={cellId(row, c)}>{c.name}{@render broken(c)}</label>
												{/if}
												{@render cell(row, c)}
											</div>
										{/if}
									{/each}
								</div>
							{:else}
								<div class="lines">
									{#each columns as c (c.id)}
										{#if !blank(row, c)}
											<div class="pair" class:head={c.id === names?.id}>
												{#if c.kind !== 'button'}
													<label for={cellId(row, c)}>{c.name}{@render broken(c)}</label>
												{/if}
												{@render cell(row, c)}
											</div>
										{/if}
									{/each}
								</div>
							{/if}
							{#if edit}{@render handle(row, i)}{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
		<div class="foot" bind:this={foot}>
			{#if !rows.length && !edit}<p class="muted">{t('Nothing here yet.')}</p>{/if}
			{#if !field.pages && rows.length > drawn}
				<button type="button" class="btn" onclick={() => (drawn += DRAWN)}>
					{t('Show {n} more', { n: Math.min(DRAWN, rows.length - drawn) })}
				</button>
			{/if}
			{#if field.pages && starts.length > 1}
				<span class="pages" role="group" aria-label={t('Pages of {field}', { field: label })}>
					<button
						type="button"
						class="quiet"
						disabled={at === 0}
						aria-label={t('Page before')}
						onclick={() => flip(-1)}
					>
						<span class="turned"><Icon name="fold" /></span>
					</button>
					<span aria-live="polite">{t('{n} of {all}', { n: at + 1, all: starts.length })}</span>
					<button
						type="button"
						class="quiet"
						disabled={at === starts.length - 1}
						aria-label={t('Next page')}
						onclick={() => flip(1)}
					>
						<Icon name="fold" />
					</button>
				</span>
			{/if}
			{#if edit}
				<form onsubmit={add} data-field="">
					{#if typable}
						<input
							bind:value={text}
							aria-label={t('New row in {field}', { field: label })}
							placeholder={t('New row')}
							autocomplete="off"
						/>
					{/if}
					<button class="quiet" aria-label={t('Add a row to {field}', { field: label })}>
						<Icon name="plus" />
					</button>
				</form>
				{#if field.from}
					<Pick
						{game}
						{thing}
						{field}
						id="{id}-add"
						add
						label={t('Add to {field}', { field: label })}
						text={source ? t('Add from {source}', { source }) : t('Add from a list')}
						onpick={take}
					/>
				{/if}
			{/if}
		</div>
	{/if}
</div>

<style>
	.table {
		flex: 1 1 100%;
		min-width: 0;
		padding: 2px 0 4px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	th,
	td {
		padding: 0;
		vertical-align: top;
		text-align: left;
	}
	thead td,
	th {
		border-bottom: 1px solid var(--rule);
	}
	th {
		padding: 2px 6px;
		color: var(--muted);
		font-weight: 400;
		overflow-wrap: anywhere;
	}
	.unseen {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	th.number {
		text-align: right;
	}
	tbody tr {
		border-bottom: 1px solid var(--hair);
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		align-items: start;
	}
	.list li {
		padding: 4px 0;
		border-bottom: 1px solid var(--hair);
	}
	.lines {
		flex: 1;
		min-width: 0;
	}
	.pair {
		display: flex;
		align-items: start;
		gap: 6px;
	}
	.pair > label {
		flex: 0 0 34%;
	}
	.pair > :global(.cell) {
		flex: 1;
	}
	/* Read down, a number stands where its line's other values do. */
	.pair > :global(.cell :is(.value, textarea)),
	.spot > :global(.cell :is(.value, textarea)) {
		text-align: left;
	}
	.head > :global(.cell) {
		font-weight: 600;
	}
	label {
		padding: calc((var(--hit) - 1lh) / 2) 0;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.cards {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		padding: 6px 0;
	}
	.cards li {
		padding: 7px;
		border: 1px solid var(--hair);
		border-radius: var(--corner);
	}
	.card {
		position: relative;
	}
	.spot {
		position: absolute;
		overflow: auto;
	}
	.spot label {
		display: block;
		padding: 0 6px;
		font-size: 13px;
		line-height: 1.3;
	}
	.dragged {
		opacity: 0.45;
	}
	.over {
		box-shadow: 0 -2px var(--red);
	}
	.under {
		box-shadow: 0 2px var(--red);
	}
	.cards .over {
		box-shadow: -3px 0 var(--red);
	}
	.cards .under {
		box-shadow: 3px 0 var(--red);
	}
	.broken {
		margin-left: 4px;
		color: var(--red);
		vertical-align: middle;
	}
	.broken :global(svg) {
		width: 14px;
		height: 14px;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 10px;
		padding-top: 4px;
	}
	.foot p {
		margin: 0;
	}
	form {
		display: flex;
		flex: 1 1 140px;
	}
	form input {
		flex: 1;
		min-width: 0;
	}
	.pages {
		display: flex;
		align-items: center;
		gap: 2px;
		color: var(--muted);
	}
	.turned {
		display: grid;
		rotate: 180deg;
	}
</style>
