<script lang="ts" module>
	export const wide = true;
</script>

<script lang="ts">
	import type { ValueProps } from '..';
	import { fieldLabel, t } from '../../text';
	import { boxAround } from '../room';
	import { branch, drawingOf } from './tree';

	/** The rows on the tree from left to right, each joined to the one it hangs from. */
	let { game, thing, field, id }: ValueProps = $props();

	const W = 128;
	const GAP = 26;
	const COLUMN = W + GAP;
	/** Letters that fit a node, about: a longer name is said whole by its tip. */
	const LONG = 15;
	/** A finger's height where a finger presses. */
	let high = $state(0);
	const line = $derived(high + 8);

	const tree = $derived(drawingOf(field.nodes ?? []));
	const picked = $derived(branch(tree.spots, String(field.value)));
	/** Why there is nothing to see, for whoever may do something about it. */
	const missing = $derived(
		!thing.edit
			? '—'
			: !field.from
				? t('Pick its table in the settings.')
				: field.nodes
					? t('Hang its rows in the settings.')
					: t('A table you may not see')
	);
	const y = (at: number) => at * line + high / 2;

	/** The one that Tab reaches, and where the arrows start. */
	let at = $state('');
	const stop = $derived(
		[at, String(field.value)].find((x) => tree.spots.some((s) => s.id === x)) ?? tree.spots[0]?.id
	);
	let drawing = $state<HTMLElement>();

	function keydown(e: KeyboardEvent) {
		const to = tree.beside(stop!, e.key);
		if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
		e.preventDefault();
		at = to;
		drawing!.querySelector<HTMLElement>(`[data-node="${to}"]`)!.focus();
	}

	const pick = (row: string) =>
		game.ask({ t: 'node', id: thing.id, field: field.id, row: row === field.value ? '' : row });

	/** Starts where the picked one is. The rest of the page stays where it is. */
	function atPicked(el: HTMLElement) {
		const node = el.querySelector<HTMLElement>('[aria-selected=true]');
		if (!node) return;
		el.scrollLeft = node.offsetLeft + W / 2 - el.clientWidth / 2;
		const box = boxAround(el);
		if (box?.closest('.box')) box.scrollTop = node.offsetTop + high / 2 - box.clientHeight / 2;
	}
</script>

<div {id} class="tree value">
	<span class="probe" bind:clientHeight={high}></span>
	{#if !tree.spots.length}
		<p class="muted">{missing}</p>
	{:else if high}
		<div class="scrolls" {@attach atPicked}>
			<div
				bind:this={drawing}
				class="drawing"
				role="tree"
				tabindex="-1"
				aria-label={fieldLabel(field)}
				style:width="{tree.deep * COLUMN + W}px"
				style:height="{tree.lines * line - 8}px"
				onkeydown={thing.edit ? keydown : undefined}
			>
				<svg aria-hidden="true">
					{#each tree.spots as s (s.id)}
						{#if s.up}
							{@const [from, to] = [s.up.depth * COLUMN + W, s.depth * COLUMN]}
							{@const bend = (from + to) / 2}
							<path
								class:lit={picked.has(s.id)}
								d="M{from} {y(s.up.line)}C{bend} {y(s.up.line)} {bend} {y(s.line)} {to} {y(s.line)}"
							/>
						{/if}
					{/each}
				</svg>
				{#each tree.spots as s (s.id)}
					<svelte:element
						this={thing.edit ? 'button' : 'span'}
						class="node"
						class:on={picked.has(s.id)}
						role="treeitem"
						tabindex={thing.edit ? (s.id === stop ? 0 : -1) : undefined}
						aria-level={s.depth + 1}
						aria-selected={s.id === field.value}
						data-node={s.id}
						data-tip={s.name.length > LONG ? s.name : undefined}
						style:left="{s.depth * COLUMN}px"
						style:top="{s.line * line}px"
						style:width="{W}px"
						onfocus={() => (at = s.id)}
						onclick={thing.edit ? () => pick(s.id) : undefined}
					>
						{s.name || '—'}
					</svelte:element>
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.tree {
		position: relative;
		flex: 1 1 100%;
		min-width: 0;
	}
	.probe {
		position: absolute;
		visibility: hidden;
		height: var(--hit);
	}
	/* Room for the picked one's outline, which the edge would cut. */
	.scrolls {
		overflow-x: auto;
		padding: 4px;
	}
	.drawing {
		position: relative;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	path {
		fill: none;
		stroke: var(--muted);
		stroke-width: 1.2;
	}
	.lit {
		stroke: var(--ink);
		stroke-width: 2.4;
	}
	.node {
		position: absolute;
		overflow: hidden;
		height: var(--hit);
		padding: 0 8px;
		border: 1px solid var(--muted);
		background: var(--paper);
		color: var(--ink);
		line-height: calc(var(--hit) - 2px);
		text-align: center;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.on {
		border-color: var(--ink);
	}
	@media (hover: hover) {
		button.node:hover {
			background: var(--soft);
		}
	}
	.node[aria-selected='true'] {
		background: var(--ink);
		color: var(--paper);
		font-weight: 600;
	}
</style>
