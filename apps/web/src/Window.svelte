<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import Body from './Body.svelte';
	import { MIN, type Win } from './desk.svelte';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import { KIND_LABEL } from './icons';
	import { follow } from './pointer';
	import PointerLayer from './PointerLayer.svelte';
	import { nothingOpen, shortcut } from './shortcuts.svelte';
	import { t } from './text';
	import { phrases } from '../worker/say';

	let { game, win, thing }: { game: Game; win: Win; thing: ViewThing } = $props();

	const desk = $derived(game.desk);
	const full = $derived(win.full || desk.narrow);
	const front = $derived(game.front?.id === win.id);
	/** Its sheet is on the screen, and this person's to arrange. */
	const arrangeable = $derived(
		thing.edit && thing.inside && (thing.kind !== 'scene' || !!win.list)
	);
	const arranging = $derived(arrangeable && desk.arranging === win.id);
	$effect(() => {
		if (!front || !arrangeable || desk.narrow) return;
		const does = arranging ? t('Finish arranging') : t('Arrange this sheet');
		return shortcut({ keys: 'e', does, once: true, run: () => desk.arrange(win.id) });
	});
	$effect(() => {
		if (!front) return;
		const run = () => desk.close(win.id);
		return shortcut({
			keys: 'w',
			does: t('Close this window'),
			once: true,
			when: nothingOpen,
			run
		});
	});
	// Always enough title in view to take hold of, whatever size the playground becomes.
	const x = $derived(Math.max(90 - win.w, Math.min(win.x, desk.width - 90)));
	const y = $derived(Math.max(0, Math.min(win.y, desk.height - MIN.title)));

	const VIEWS = phrases({ map: 'Map', list: 'List', places: 'Places' });
	const nested = $derived(game.holds(thing.id).some((x) => x.kind === 'scene'));
	const view = $derived(win.places && nested ? 'places' : win.list ? 'list' : 'map');

	const EDGE = 10;
	const SIDES = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'];

	function snapAt(px: number, py: number) {
		const { width: w, height: h } = desk;
		if (py < EDGE) return { x: 0, y: 0, w, h };
		if (px < EDGE) return { x: 0, y: 0, w: w / 2, h };
		if (px > w - EDGE) return { x: w / 2, y: 0, w: w / 2, h };
		return null;
	}

	function drag(e: PointerEvent) {
		if (e.button || desk.narrow || (e.target as Element).closest('button')) return;
		const area = (e.currentTarget as Element).closest('.playground')!.getBoundingClientRect();
		let from = { x, y };
		follow(e, {
			move: (m, dx, dy) => {
				if (win.full) {
					win.full = false;
					from = { x: e.clientX - area.left - win.w / 2, y: 0 };
				}
				win.x = from.x + dx;
				win.y = from.y + dy;
				desk.snap = snapAt(m.clientX - area.left, m.clientY - area.top);
			},
			up: () => {
				const s = desk.snap;
				if (!s) Object.assign(win, { x, y });
				else if (s.w === desk.width) Object.assign(win, { full: true, x: from.x, y: from.y });
				else Object.assign(win, s);
			},
			end: () => (desk.snap = null)
		});
	}

	function resize(e: PointerEvent, side: string) {
		if (e.button || full) return;
		const a = { x, y, w: win.w, h: win.h };
		follow(e, {
			move: (_, dx, dy) => {
				if (side.includes('e')) win.w = Math.max(MIN.w, a.w + dx);
				if (side.includes('s')) win.h = Math.max(MIN.h, a.h + dy);
				if (side.includes('w')) {
					win.w = Math.max(MIN.w, a.w - dx);
					win.x = a.x + a.w - win.w;
				}
				if (side.includes('n')) {
					win.h = Math.max(MIN.h, a.h - dy);
					win.y = a.y + a.h - win.h;
				}
			}
		});
	}

	/** Arrows move the window, and with Shift they size it. */
	function keys(e: KeyboardEvent) {
		const step = {
			ArrowLeft: [-20, 0],
			ArrowRight: [20, 0],
			ArrowUp: [0, -20],
			ArrowDown: [0, 20]
		}[e.key];
		if (!step || full || e.target !== e.currentTarget) return;
		e.preventDefault();
		if (e.shiftKey) {
			win.w = Math.max(MIN.w, win.w + step[0]);
			win.h = Math.max(MIN.h, win.h + step[1]);
		} else Object.assign(win, { x: x + step[0], y: y + step[1] });
	}

	/**
	 * A press brings the window forward and selects its thing. One on a thing inside waits for
	 * the click: a drag out of this window must not bring it in front of where it is going.
	 */
	function press(e: MouseEvent) {
		const target = e.target as Element;
		if (target.closest('[data-close]')) return;
		const onThing = !!target.closest('.thing');
		if (onThing !== (e.type === 'click')) return;
		desk.raise(win.id);
		if (!onThing) desk.selected = win.id;
	}
</script>

<section
	class="window"
	class:full
	class:front
	aria-label={thing.name}
	data-window={win.id}
	style:z-index={win.z}
	style:left="{full ? 0 : x}px"
	style:top="{full ? 0 : y}px"
	style:width={full ? '100%' : `${win.w}px`}
	style:height={full ? '100%' : `${win.h}px`}
	onpointerdowncapture={press}
	onclickcapture={press}
>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<header
		tabindex="0"
		role="group"
		aria-label={t('Move {thing} with the arrow keys', { thing: thing.name })}
		onpointerdown={drag}
		ondblclick={(e) => {
			if (!(e.target as Element).closest('button')) win.full = !win.full;
		}}
		onkeydown={keys}
	>
		<Icon name={thing.kind} />
		<b class="names">{thing.name}</b>
		<span class="kind">{t(KIND_LABEL[thing.kind])}</span>
		{#if thing.kind === 'scene' && thing.inside}
			<div class="look" role="group" aria-label={t('Show as')}>
				{#each Object.entries(VIEWS) as [as, label] (as)}
					{#if as !== 'places' || nested}
						<button
							aria-pressed={view === as}
							onclick={() => Object.assign(win, { list: as === 'list', places: as === 'places' })}
						>
							{t(label)}
						</button>
					{/if}
				{/each}
			</div>
		{/if}
		{#if arranging}
			<button class="done" onclick={() => desk.arrange(win.id)}>{t('Done')}</button>
		{:else if arrangeable}
			<button
				class="tool"
				aria-label={t('Arrange')}
				data-tip={t('Arrange this sheet')}
				onclick={() => desk.arrange(win.id)}
			>
				<Icon name="arrange" />
			</button>
		{/if}
		{#if !desk.narrow}
			<button
				class="tool"
				aria-label={win.full ? t('Back to its size') : t('Fill the playground')}
				data-tip={win.full ? t('Back to its size') : t('Fill the playground')}
				onclick={() => (win.full = !win.full)}
			>
				<Icon name={win.full ? 'unfill' : 'fill'} />
			</button>
		{/if}
		<button class="tool" aria-label={t('Close')} data-close onclick={() => desk.close(win.id)}>
			<Icon name="close" />
		</button>
	</header>
	<div class="body" class:over={game.carried?.over === thing.id} data-drop={thing.id}>
		<Body {game} {thing} list={view === 'list'} />
	</div>
	<PointerLayer {game} id={win.id} />
	{#each full ? [] : SIDES as side (side)}
		<div class="side {side}" aria-hidden="true" onpointerdown={(e) => resize(e, side)}></div>
	{/each}
</section>

<style>
	.window {
		position: absolute;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border: var(--edge);
		background: var(--paper);
		box-shadow: var(--window-shadow);
	}
	.front {
		box-shadow: var(--front-shadow);
	}
	.full {
		border-width: 0;
	}
	header {
		display: flex;
		flex: none;
		align-items: center;
		gap: 8px;
		height: 38px;
		padding-left: 12px;
		border-bottom: var(--edge);
		container-type: inline-size;
		cursor: default;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	header:focus-visible {
		outline-offset: -3px;
	}
	.front header {
		background: var(--bar);
		color: var(--on-bar);
	}
	b {
		overflow: hidden;
		font-size: 18px;
		line-height: 1.4;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.kind {
		flex: 1 1 0;
		overflow: hidden;
		opacity: 0.7;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.look {
		display: flex;
		flex: none;
		margin-right: 4px;
		border: 1px solid currentColor;
	}
	.look button {
		padding: 1px 9px;
	}
	.look [aria-pressed='true'] {
		background: var(--ink);
		color: var(--paper);
	}
	.front .look [aria-pressed='true'] {
		background: var(--on-bar);
		color: var(--bar-pressed);
	}
	/* Too narrow for both, it offers only the other. */
	@container (max-width: 320px) {
		.look [aria-pressed='true'] {
			display: none;
		}
	}
	.tool {
		display: grid;
		flex: none;
		place-items: center;
		width: 36px;
		height: 100%;
	}
	.done {
		flex: none;
		min-height: 26px;
		margin-right: 4px;
		padding: 0 12px;
		background: var(--red);
		color: var(--on-red);
		font-weight: 600;
	}
	.tool + .tool {
		margin-left: -8px;
	}
	.tool:hover {
		background: rgb(128 128 128 / 0.35);
	}
	.tool[data-close]:hover {
		background: var(--red);
		color: var(--on-red);
	}
	.tool :global(svg) {
		width: 14px;
		height: 14px;
	}
	.body {
		flex: 1;
		overflow: auto;
	}
	.body.over {
		box-shadow: inset 0 0 0 3px var(--red);
	}
	.side {
		position: absolute;
		touch-action: none;
	}
	.n,
	.s {
		left: 8px;
		right: 8px;
		height: 5px;
		cursor: ns-resize;
	}
	.w,
	.e {
		top: 38px;
		bottom: 8px;
		width: 5px;
		cursor: ew-resize;
	}
	.n,
	.nw,
	.ne {
		top: 0;
	}
	.s,
	.sw,
	.se {
		bottom: 0;
	}
	.w,
	.nw,
	.sw {
		left: 0;
	}
	.e,
	.ne,
	.se {
		right: 0;
	}
	.nw,
	.ne,
	.sw,
	.se {
		width: 8px;
		height: 8px;
	}
	.sw,
	.se {
		width: 14px;
		height: 14px;
	}
	.nw,
	.se {
		cursor: nwse-resize;
	}
	.ne,
	.sw {
		cursor: nesw-resize;
	}
	@media (max-width: 700px) {
		header {
			height: 46px;
		}
		.tool {
			width: 46px;
		}
		.look button,
		.done {
			min-height: 32px;
			padding: 0 12px;
		}
	}
</style>
