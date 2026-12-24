<script lang="ts">
	import { cardBox, frame, labelled, placed, spot } from 'engine/cards';
	import type { Column } from 'engine/doc';
	import { clamp, SNAP, type Box } from 'engine/layout';
	import type { ViewColumn } from '../../../worker/protocol';
	import Icon from '../../Icon.svelte';
	import { follow } from '../../pointer';
	import { t } from '../../text';
	import { columnsOf, rowsOf, type Place } from './table';

	/** One sample card, on which each column is dragged to where it stands on all of them. */
	let { game, thing, field }: Place = $props();

	const columns = $derived(columnsOf(field));
	const on = $derived(placed(columns as Column[]));
	const off = $derived(columns.filter((c) => !c.box));
	const sample = $derived(rowsOf(field)[0]);
	const size = $derived(frame(columns as Column[]));

	let chosen = $state('');
	/** What this person holds, theirs until the room has it. */
	let held = $state.raw<{ id: string; box: Box } | null>(null);
	$effect.pre(() => {
		void columns;
		if (!game.conn.unsent) held = null;
	});
	const boxOf = (c: ViewColumn) => (held?.id === c.id ? held.box : c.box!);

	const send = (column: string, m: { box?: Box | null; hideLabel?: boolean }) =>
		game.send({ t: 'cardPlace', id: thing.id, field: field.id, column, ...m });

	/** What a column may be is only ever on the card, and on its dots. */
	const within = (b: Box): Box => clamp({ ...b, x: Math.max(0, b.x), y: Math.max(0, b.y) });

	function drag(e: PointerEvent, c: ViewColumn, sizing: boolean) {
		if (e.button) return;
		e.stopPropagation();
		chosen = c.id;
		const from = boxOf(c);
		follow(
			e,
			{
				move: (_, dx, dy) => {
					const by = sizing
						? { ...from, w: from.w + dx, h: from.h + dy }
						: { ...from, x: from.x + dx, y: from.y + dy };
					held = { id: c.id, box: within(by) };
				},
				up: () => held && send(c.id, { box: held.box })
			},
			e.pointerType !== 'mouse'
		);
	}

	function keys(e: KeyboardEvent, c: ViewColumn) {
		const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
			e.key
		];
		if (step) {
			const [dx, dy] = step.map((n) => n * SNAP);
			const b = boxOf(c);
			const box = within(
				e.shiftKey ? { ...b, w: b.w + dx, h: b.h + dy } : { ...b, x: b.x + dx, y: b.y + dy }
			);
			held = { id: c.id, box };
			send(c.id, { box });
		} else if (e.key === 'Delete' || e.key === 'Backspace') send(c.id, { box: null });
		else return;
		e.preventDefault();
		e.stopPropagation();
	}

	function shown(c: ViewColumn): string {
		const v = sample?.cells[c.id];
		if (v === undefined || c.kind === 'image') return '';
		if (Array.isArray(v)) return v.map((x) => (x === true ? '■' : x === false ? '□' : x)).join(' ');
		return typeof v === 'object' ? `${v.cur}/${v.max}` : String(v);
	}
	const picked = $derived(on.find((c) => c.id === chosen));
</script>

<h4>{t('One card, for all of them')}</h4>
<div class="scroll">
	<div
		class="sample"
		style:width="{size.x + size.w + 32}px"
		style:height="{size.y + size.h + 32}px"
	>
		{#each on as c (c.id)}
			{@const b = boxOf(c as ViewColumn)}
			<button
				type="button"
				class="part"
				aria-pressed={chosen === c.id}
				aria-label={t('{column} on the card', { column: c.name })}
				data-tip={t('Arrow keys move it, with Shift they size it.')}
				style:left="{b.x}px"
				style:top="{b.y}px"
				style:width="{b.w}px"
				style:height="{b.h}px"
				onpointerdown={(e) => drag(e, c as ViewColumn, false)}
				onfocus={() => (chosen = c.id)}
				onkeydown={(e) => keys(e, c as ViewColumn)}
			>
				{#if labelled(c)}<small>{c.name}</small>{/if}
				<span>{shown(c as ViewColumn) || (labelled(c) ? '' : c.name)}</span>
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<i class="corner" onpointerdown={(e) => drag(e, c as ViewColumn, true)}></i>
			</button>
		{/each}
	</div>
</div>
{#if picked}
	<div class="buttons">
		<button
			type="button"
			class="btn"
			aria-pressed={!picked.hideLabel}
			onclick={() => send(picked.id, { hideLabel: !picked.hideLabel })}
		>
			{t('Name of {column}', { column: picked.name })}
		</button>
		<button type="button" class="btn" onclick={() => send(picked.id, { box: null })}>
			<Icon name="close" />{t('Off the card')}
		</button>
	</div>
{/if}
{#if off.length}
	<div class="buttons">
		{#each off as c (c.id)}
			<button
				type="button"
				class="btn"
				onclick={() =>
					send(c.id, {
						box: on.length ? spot(columns as Column[], c.kind) : cardBox(c.kind, { x: 0, y: 0 })
					})}
			>
				<Icon name="plus" />{c.name}
			</button>
		{/each}
	</div>
{/if}

<style>
	h4 {
		margin: 8px 0 4px;
		color: var(--muted);
		font: inherit;
	}
	.scroll {
		max-height: 60vh;
		overflow: auto;
		border: 1px solid var(--hair);
		background: var(--paper);
	}
	.sample {
		position: relative;
		min-width: 100%;
	}
	.part {
		position: absolute;
		overflow: hidden;
		padding: 2px 6px;
		border: 1px solid var(--hair);
		text-align: left;
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
	}
	.part[aria-pressed='true'] {
		border-color: var(--red);
	}
	small {
		display: block;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.3;
	}
	span {
		overflow-wrap: anywhere;
	}
	.corner {
		position: absolute;
		right: 0;
		bottom: 0;
		width: 14px;
		height: 14px;
		border: solid var(--red);
		border-width: 0 2px 2px 0;
		opacity: 0;
		cursor: nwse-resize;
	}
	.part[aria-pressed='true'] .corner {
		opacity: 1;
	}
	@media (pointer: coarse) {
		.corner {
			width: 26px;
			height: 26px;
		}
	}
	.buttons {
		margin-top: 6px;
	}
	.btn[aria-pressed='true'] {
		background: var(--ink);
		color: var(--paper);
	}
	.btn :global(svg) {
		width: 12px;
		height: 12px;
	}
</style>
