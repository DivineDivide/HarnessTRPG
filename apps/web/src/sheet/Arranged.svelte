<script lang="ts">
	import { readingOrder } from 'engine/layout';
	import { arranged, laidOut } from '../../worker/spots';
	import type { ViewThing } from '../../worker/protocol';
	import FieldRow from '../FieldRow.svelte';
	import type { Game } from '../game.svelte';
	import Holds from '../Holds.svelte';
	import { shortcut } from '../shortcuts.svelte';
	import { t } from '../text';
	import { Arranging } from './arranging.svelte';
	import { itemsOf, tooNarrow } from './items';
	import { layers } from './layers';
	import Placed from './Placed.svelte';
	import Stage from './Stage.svelte';
	import Tabs from './Tabs.svelte';
	import Tools from './Tools.svelte';

	/** A sheet with its tabs, in play or being arranged. */
	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const desk = $derived(game.desk);
	const laying = $derived(thing.edit && desk.arranging === thing.id);
	const front = $derived(game.front?.id === thing.id);
	const sheet = $derived(laying ? laidOut(thing) : thing);
	const all = $derived(itemsOf(sheet, game.holds(thing.id)));
	const tab = $derived(
		sheet.tabs!.find((x) => x.id === desk.tabs[thing.id])?.id ?? sheet.tabs![0].id
	);
	const here = $derived(all.placed.filter((i) => i.tab === tab && (laying || !i.field?.off)));
	let width = $state(0);
	const column = $derived(
		!laying &&
			(desk.narrow ||
				tooNarrow(
					here.map((i) => i.box),
					width
				))
	);

	/** Fields that have another way to show, or only shape a scene's map. */
	const ELSEWHERE = ['picture', 'columns', 'rows'];
	const extra = $derived(
		all.fields.filter((f) => !f.off && !ELSEWHERE.includes(f.label.toLowerCase()))
	);
	const face = $derived(
		all.fields.some((f) => f.label.toLowerCase() === 'picture') && sheet.picture
	);

	const hands = new Arranging(() => ({ game, sheet, tab, items: here }));

	function pick(id: string) {
		desk.tabs[thing.id] = id;
		hands.choose([]);
	}

	const together = (list: Parameters<typeof shortcut>[0][]) => {
		const ends = list.map(shortcut);
		return () => ends.forEach((end) => end());
	};
	$effect(() => {
		const tabs = sheet.tabs!;
		if (!front || tabs.length < 2) return;
		return together(
			tabs.slice(0, 9).map((x, i) => ({
				keys: String(i + 1),
				does: t('Show the tab {tab}', { tab: x.name }),
				run: () => pick(x.id)
			}))
		);
	});
	$effect(() => {
		if (!front || !laying) return;
		return shortcut({ keys: 'mod+v', does: t('Paste fields'), run: () => hands.paste() });
	});
	$effect(() => {
		if (!front || !laying || !hands.chosen.length) return;
		const bind = () => hands.bind();
		const remove = { does: t('Remove what is selected'), run: () => hands.remove() };
		return together([
			{ keys: 'mod+c', does: t('Copy fields'), run: () => hands.copy() },
			...(hands.binding === 'bind'
				? [{ keys: 'mod+g', does: t('Bind, to move as one'), run: bind }]
				: []),
			...(hands.binding === 'unbind'
				? [{ keys: 'mod+shift+g', does: t('Unbind'), run: bind }]
				: []),
			...layers().map(({ to, name, keys }) => ({
				...{ keys, does: name, once: true as const },
				run: () => hands.layer(to)
			})),
			{ keys: 'delete', ...remove },
			{ keys: 'backspace', ...remove }
		]);
	});

	const FAR = 5;
	const ARROWS: Record<string, [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1]
	};
	let nudging = false;

	/** Arrows are held down and let go, which a shortcut knows nothing of. */
	function keydown(e: KeyboardEvent) {
		if (!laying || !front || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
		if ((e.target as Element).closest('input, textarea, [contenteditable], [role=combobox]'))
			return;
		const step = ARROWS[e.key];
		if (step && hands.chosen.length) {
			e.preventDefault();
			const [dx, dy] = step.map((n) => n * (e.shiftKey ? FAR : 1));
			nudging = true;
			hands.nudge(dx, dy, e.altKey);
		} else if (e.key === 'Escape') {
			if (hands.chosen.length) hands.choose([]);
			else desk.arrange(thing.id);
		}
	}
	function letGo() {
		if (nudging) hands.land();
		nudging = false;
	}
</script>

<svelte:window onkeydown={keydown} onkeyup={(e) => ARROWS[e.key] && letGo()} onblur={letGo} />

<div class="arranged" bind:clientWidth={width}>
	{#if laying || sheet.tabs!.length > 1}<Tabs {game} {sheet} {tab} {laying} {pick} />{/if}
	{#if laying}<Tools {game} {sheet} {hands} loose={all} />{/if}
	{#if column}
		<!-- Nobody's pointer means anything here: the sheet has another shape for the others. -->
		<span class="nowhere" data-surface></span>
		<div class="column">
			{#each readingOrder(here) as item (item.id)}
				<div class="item" class:open={item.thing && item.thing.kind !== 'move'}>
					<Placed {game} {sheet} {item} />
				</div>
			{:else}
				<p class="muted">{t('Nothing on this tab yet.')}</p>
			{/each}
		</div>
	{:else if width}
		{#if !arranged(thing)}<span class="nowhere" data-surface></span>{/if}
		{#key tab}
			<Stage
				{game}
				{sheet}
				{tab}
				items={here}
				hands={laying ? hands : null}
				kept={arranged(thing)}
			/>
		{/key}
	{/if}
	{#if !laying && (extra.length || all.things.length || face)}
		<div class="extra" class:column>
			{#if face}<img src={face} alt={sheet.name} referrerpolicy="no-referrer" />{/if}
			{#each extra as f (f.id)}<FieldRow {game} thing={sheet} field={f} />{/each}
			<Holds {game} {thing} all={all.things} />
		</div>
	{/if}
</div>

<style>
	.arranged {
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
	}
	.nowhere {
		position: absolute;
		left: -10000px;
	}
	.column {
		padding: 10px 14px;
	}
	.item {
		margin-bottom: 6px;
	}
	.item > :global(img) {
		width: auto;
		height: auto;
		max-width: 100%;
		max-height: 260px;
		border: var(--edge);
	}
	.open {
		margin-block: 10px;
		padding: 6px 10px;
		border: 1px solid var(--hair);
	}
	/* What nobody has given a place yet, so that nothing is lost from sight. */
	.extra {
		flex: none;
		max-height: 40%;
		padding: 6px 14px 10px;
		overflow: auto;
		border-top: 1px solid var(--hair);
	}
	.extra.column {
		max-height: none;
		overflow: visible;
	}
	.extra img {
		max-width: 96px;
		max-height: 96px;
		border: var(--edge);
	}
</style>
