<script lang="ts">
	import type { Layer } from 'engine/layout';
	import type { FieldKind } from '../../worker/fields';
	import type { ViewThing } from '../../worker/protocol';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import type { IconName } from '../icons';
	import { follow } from '../pointer';
	import { written } from '../shortcuts.svelte';
	import { t } from '../text';
	import { sizeFor, type Arranging } from './arranging.svelte';
	import type { Items } from './items';
	import { KIND_WORD, OFFERED, READY_TABLES, type ReadyTable } from './kinds';

	/** What the hands on a sheet can take: kinds of field, what has no place yet, and tools. */
	let {
		game,
		sheet,
		hands,
		loose
	}: { game: Game; sheet: ViewThing; hands: Arranging; loose: Items } = $props();

	interface Piece {
		key: string;
		name: string;
		kind: FieldKind | ViewThing['kind'];
		icon?: IconName;
		/** What has no place yet, by its id; without one it is a kind of field to make. */
		id?: string;
		/** A ready-made table, by its name. */
		ready?: ReadyTable;
	}
	const pieces = $derived<Piece[]>([
		...OFFERED.map((kind) => ({ key: `+${kind}`, name: t(KIND_WORD[kind]), kind })),
		...READY_TABLES.map((ready) => ({
			key: `+${ready}`,
			name: t(ready),
			kind: 'table' as const,
			ready
		})),
		...loose.fields.map((f) => ({ key: f.id, id: f.id, name: f.label, kind: f.kind })),
		...loose.things.map((x) => ({
			key: x.id,
			id: x.id,
			name: x.name,
			kind: x.kind,
			icon: x.kind as IconName
		}))
	]);

	const only = $derived(hands.group.length === 1 ? hands.group[0] : undefined);
	const none = $derived(!hands.chosen.length);
	const fields = $derived(hands.group.filter((i) => i.field));
	const bare = $derived(!!fields.length && fields.every((i) => i.field!.hideLabel));

	const LAYERS: [Layer, IconName, string][] = $derived([
		['front', 'front', t('To the front')],
		['forward', 'forward', t('One forward')],
		['backward', 'backward', t('One back')],
		['back', 'behind', t('Behind all')]
	]);

	const land = (p: Piece, at?: { x: number; y: number }) =>
		p.id ? hands.put(p.id, p.kind, at) : hands.add(p.kind as FieldKind, at, p.ready);

	let dragged = false;
	function take(e: PointerEvent, p: Piece) {
		dragged = false;
		if (e.button) return;
		let at: { x: number; y: number } | null = null;
		follow(
			e,
			{
				move: (m) => {
					dragged = true;
					at = hands.toSheet(m.clientX, m.clientY);
					hands.ghost = at && { name: p.name, box: hands.boxAt(sizeFor(p.kind), at) };
				},
				up: () => at && land(p, at),
				end: () => (hands.ghost = null)
			},
			e.pointerType !== 'mouse'
		);
	}

	function rename(e: Event & { currentTarget: HTMLInputElement }) {
		const text = e.currentTarget.value.trim();
		if (!only) return;
		if (!text || text === only.name) e.currentTarget.value = only.name;
		else if (only.thing) game.send({ t: 'rename', id: only.id, name: text });
		else game.send({ t: 'renameField', id: sheet.id, field: only.id, text });
	}
</script>

{#snippet tool(icon: IconName, name: string, run: () => void, off: boolean, keys = '', on = false)}
	<button
		class="tool"
		class:on
		aria-label={name}
		data-tip={keys ? `${name} (${written(keys)})` : name}
		disabled={off}
		onclick={run}
	>
		<Icon name={icon} />
	</button>
{/snippet}

<div class="row" role="group" aria-label={t('Add to the sheet')}>
	{#each pieces as p, i (p.key)}
		<button
			class="piece"
			class:own={p.id}
			class:first={p.id && !pieces[i - 1]?.id}
			data-piece={p.key}
			aria-label={p.id
				? t('Put {name} on the sheet', { name: p.name })
				: t('Add a field: {kind}', { kind: p.name.toLowerCase() })}
			onpointerdown={(e) => take(e, p)}
			onclick={() => dragged || land(p)}
		>
			<Icon name={p.icon ?? 'plus'} />{p.name}
		</button>
	{/each}
</div>
<div class="row tools" role="group" aria-label={t('What is selected')}>
	{#if only}
		{#key only.id}
			<input
				aria-label={t('Name')}
				autocomplete="off"
				maxlength={only.thing ? 80 : 40}
				value={only.name}
				{@attach hands.nameable}
				onchange={rename}
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
			/>
		{/key}
	{:else}
		<span class="muted">
			{none ? t('Nothing selected') : t('{n} selected', { n: hands.chosen.length })}
		</span>
	{/if}
	{@render tool(
		'letter',
		bare ? t('Show the name') : t('Hide the name'),
		() => hands.names(),
		!fields.length,
		'',
		bare
	)}
	{@render tool(
		hands.binding === 'unbind' ? 'unbind' : 'bind',
		hands.binding === 'unbind' ? t('Unbind') : t('Bind, to move as one'),
		() => hands.bind(),
		!hands.binding,
		hands.binding === 'unbind' ? 'mod+shift+g' : 'mod+g'
	)}
	{#each LAYERS as [to, icon, name] (to)}
		{@render tool(icon, name, () => hands.layer(to), none)}
	{/each}
	{@render tool('copy', t('Copy'), () => hands.copy(), !fields.length, 'mod+c')}
	{@render tool('paste', t('Paste'), () => hands.paste(), false, 'mod+v')}
	{@render tool(
		'bin',
		fields.length || none ? t('Remove') : t('Take off the sheet'),
		() => hands.remove(),
		none,
		'delete'
	)}
</div>

<style>
	.row {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
		padding: 4px 8px;
		overflow-x: auto;
		border-bottom: 1px solid var(--hair);
		scrollbar-width: none;
	}
	.piece {
		display: flex;
		flex: none;
		align-items: center;
		gap: 5px;
		min-height: calc(var(--hit) - 4px);
		padding: 0 9px;
		border: var(--tag-edge);
		border-radius: var(--tag-corner);
		cursor: grab;
		touch-action: pan-x;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.own {
		border-style: dashed;
	}
	.first {
		margin-left: 10px;
	}
	@media (hover: hover) {
		.piece:hover,
		.tool:hover:not(:disabled) {
			background: var(--ink);
			color: var(--paper);
		}
	}
	.piece :global(svg) {
		width: 12px;
		height: 12px;
		stroke-width: 2;
	}
	.tools {
		gap: 0;
	}
	input,
	.muted {
		flex: 1 0 110px;
		max-width: 260px;
		margin-right: 8px;
		padding: 3px 6px;
	}
	.tool {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--hit);
		height: var(--hit);
	}
	.tool.on {
		background: var(--soft);
		box-shadow: inset 0 0 0 1px var(--ink);
	}
	.tool:disabled {
		color: var(--muted);
		opacity: 0.4;
	}
	.tool :global(svg) {
		width: 16px;
		height: 16px;
	}
</style>
