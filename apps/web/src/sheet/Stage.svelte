<script lang="ts">
	import { byLayer, EDGE, readingOrder, SNAP, type Corner } from 'engine/layout';
	import { fit, HOME, opening, toSheet, toShow, zoomAt, type View } from 'engine/view';
	import { setContext, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { ViewThing } from '../../worker/protocol';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { follow } from '../pointer';
	import { t } from '../text';
	import type { Arranging } from './arranging.svelte';
	import { MARGIN, type Item } from './items';
	import Placed from './Placed.svelte';
	import Zoom from './Zoom.svelte';

	/** One tab of a sheet, to move and zoom in, and to arrange while `hands` are on it. */
	let {
		game,
		sheet,
		tab,
		items,
		hands,
		kept
	}: {
		game: Game;
		sheet: ViewThing;
		tab: string;
		items: Item[];
		hands: Arranging | null;
		/** Whether the others have this sheet too, and not still the column. */
		kept: boolean;
	} = $props();
	/** What stands in one of its boxes has that box's height and no more. */
	setContext('boxed', true);

	const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];

	let stage: HTMLElement;
	let w = $state(0);
	let h = $state(0);
	let panning = $state(false);
	/** Boxes are drawn in their own order, so that none loses the focus by moving. */
	const drawn = $derived(hands ? items : readingOrder(items));
	const layer = $derived(new Map(byLayer(items).map((i, z) => [i.id, z + 1])));

	const key = $derived(`${sheet.id}:${tab}`);
	const boxes = $derived(items.map((i) => i.box));
	/** While arranging, a box that moves must not make the sheet move under the hand. */
	const opened = $derived(hands ? untrack(() => boxes) : boxes);
	const view = $derived<View>(game.desk.views[key] ?? (w ? opening(opened, w, h, MARGIN) : HOME));
	const ox = $derived(Math.round(w / 2 - view.x * view.z));
	const oy = $derived(Math.round(h / 2 - view.y * view.z));

	function look(v: View) {
		game.desk.views[key] = v;
	}
	/** Moves on over the sheet, by pixels of the screen. */
	const shift = (dx: number, dy: number) =>
		look({ ...view, x: view.x + dx / view.z, y: view.y + dy / view.z });
	// The pointers of others stand on the sheet, and are drawn anew when what is under them scrolls.
	$effect(() => {
		void [ox, oy, view.z];
		stage.dispatchEvent(new Event('scroll'));
	});

	/**
	 * Only the browser itself can scroll the stage, to what was searched for or to where one types.
	 * The sheet moves as far instead, since the zoom would go along with a scroll.
	 */
	function scrolled() {
		const { scrollLeft: x, scrollTop: y } = stage;
		if (!x && !y) return;
		stage.scrollTo(0, 0);
		shift(x, y);
	}

	/**
	 * Since a press and until a key: what a press gives the focus must not move away under the
	 * pointer, and a finger gives it only after it lifts.
	 */
	let pressed = false;

	/**
	 * Brings in what the keyboard reaches. A browser would show no more of a text than its cursor,
	 * and nothing above or left of the stage, since no scroll goes below 0.
	 */
	function reveal(e: FocusEvent) {
		const target = e.target as Element;
		if (pressed || !target.matches(':focus-visible') || target.closest('[popover]')) return;
		// Its box may scroll too. What this does to the stage is taken back.
		target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		stage.scrollTo(0, 0);
		const [s, r] = [stage, target].map((el) => el.getBoundingClientRect());
		const dx = toShow(r.left - s.left, r.width, s.width);
		const dy = toShow(r.top - s.top, r.height, s.height);
		if (dx || dy) shift(dx, dy);
	}

	/** A point of the screen, from the middle of the stage as a view measures it. */
	function fromMiddle(x: number, y: number): [number, number] {
		const r = stage.getBoundingClientRect();
		return [x - r.left - r.width / 2, y - r.top - r.height / 2];
	}
	const at = (e: { clientX: number; clientY: number }) =>
		toSheet(view, ...fromMiddle(e.clientX, e.clientY));

	$effect(() => {
		if (!hands) return;
		hands.middle = () => ({ x: view.x, y: view.y });
		hands.toSheet = (x, y) => {
			const over = document.elementFromPoint(x, y);
			return over && stage.contains(over) ? at({ clientX: x, clientY: y }) : null;
		};
	});

	/** Fingers on the sheet: two of them move and zoom it, whatever the first had begun. */
	const fingers = new Map<number, PointerEvent>();
	let pinch: { view: View; x: number; y: number; far: number } | null = null;
	/** Goes up as a pinch begins, which ends what a single finger was doing. */
	let turn = 0;
	const between = () => {
		const [a, b] = [...fingers.values()];
		const [x, y] = fromMiddle((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
		return { x, y, far: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1 };
	};

	function touch(e: PointerEvent) {
		if (e.type === 'pointerdown') fingers.set(e.pointerId, e);
		else if (!fingers.has(e.pointerId)) return;
		else if (e.type === 'pointermove') {
			fingers.set(e.pointerId, e);
			if (!pinch) return;
			const now = between();
			const from = toSheet(pinch.view, pinch.x, pinch.y);
			const z = zoomAt(pinch.view, (pinch.view.z * now.far) / pinch.far).z;
			look({ x: from.x - now.x / z, y: from.y - now.y / z, z });
			return;
		} else fingers.delete(e.pointerId);
		pinch = fingers.size === 2 ? { view, ...between() } : null;
		if (!pinch) return;
		turn++;
		hands?.cancel();
	}

	function pan(e: PointerEvent) {
		const from = view;
		const mine = turn;
		panning = true;
		follow(e, {
			move: (_, dx, dy) => {
				if (mine === turn) look({ ...from, x: from.x - dx / from.z, y: from.y - dy / from.z });
			},
			end: () => (panning = false)
		});
	}

	function down(e: PointerEvent) {
		pressed = true;
		if (e.pointerType === 'touch') touch(e);
		const target = e.target as Element;
		if (pinch || target.closest('.zoom')) return;
		const id = target.closest<HTMLElement>('.box')?.dataset.box;
		if (e.button === 1 || (!e.button && !id && !hands)) return pan(e);
		if (e.button || !hands) return;
		if (!id) return net(e, hands);
		const corner = target.closest<HTMLElement>('[data-corner]')?.dataset.corner as Corner;
		grab(e, hands, id, corner);
	}

	function net(e: PointerEvent, hands: Arranging) {
		const before = e.shiftKey ? hands.chosen : [];
		const a = at(e);
		const mine = turn;
		hands.choose(before);
		follow(e, {
			move: (m) => {
				if (mine !== turn) return;
				const b = at(m);
				const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
				hands.catch({ x, y, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }, before);
			},
			end: () => (hands.net = null)
		});
	}

	function grab(e: PointerEvent, hands: Arranging, id: string, corner?: Corner) {
		const held = hands.chosen.includes(id);
		if (!corner) hands.press(id, e.shiftKey);
		if (e.shiftKey && !corner) return;
		const from = hands.hold();
		const a = at(e);
		const mine = turn;
		let dragged = false;
		follow(e, {
			move: (m) => {
				if (mine !== turn) return;
				dragged = true;
				const b = at(m);
				if (corner) hands.size(from, corner, b.x - a.x, b.y - a.y);
				else hands.move(from, id, b.x - a.x, b.y - a.y);
			},
			up: () => hands.land(),
			end: () => {
				hands.cancel();
				if (held && !dragged && !corner && mine === turn) hands.narrow(id);
			}
		});
	}

	const scrolls = (el: Element, dx: number, dy: number) =>
		(dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) ||
		(dy < 0 && el.scrollTop > 0) ||
		(dx > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1) ||
		(dx < 0 && el.scrollLeft > 0);

	const LINE = 16;
	/** The most one turn of a wheel zooms, so that a mouse's notch is a step and not a leap. */
	const NOTCH = 25;

	// Not Svelte's `onwheel`, which can't keep the browser from zooming the whole page.
	const wheel: Attachment<HTMLElement> = (el) => {
		const on = (e: WheelEvent) => {
			const k = e.deltaMode === 1 ? LINE : 1;
			const [dx, dy] = [e.deltaX * k, e.deltaY * k];
			const zooms = e.ctrlKey || e.metaKey;
			// A long text scrolls first, as it would on any page.
			const box = (e.target as Element).closest('.content');
			if (!zooms && box && scrolls(box, dx, dy)) return;
			e.preventDefault();
			if (!zooms) return shift(dx, dy);
			const by = Math.max(-NOTCH, Math.min(NOTCH, dy));
			look(zoomAt(view, view.z * Math.exp(-by / 100), ...fromMiddle(e.clientX, e.clientY)));
		};
		el.addEventListener('wheel', on, { passive: false });
		return () => el.removeEventListener('wheel', on);
	};

	/** Reached by the keyboard, a box is selected. */
	function focused(e: FocusEvent, item: Item) {
		if (!hands || !(e.target as Element).matches(':focus-visible')) return;
		if (!hands.chosen.includes(item.id)) hands.press(item.id, false);
	}

	// All tabs side by side on one surface, so that a pointer on another tab is out of sight here.
	const place = $derived(
		Math.max(
			0,
			sheet.tabs!.findIndex((x) => x.id === tab)
		)
	);
	const wide = 2 * EDGE;
</script>

<svelte:window
	onpointermove={touch}
	onpointerup={touch}
	onpointercancel={touch}
	onkeydowncapture={() => (pressed = false)}
/>

<!-- svelte-ignore a11y_no_static_element_interactions: the zoom and Tab do by key what it does by hand -->
<div
	class="stage"
	class:laying={hands}
	class:panning
	bind:this={stage}
	bind:clientWidth={w}
	bind:clientHeight={h}
	onpointerdown={down}
	onscroll={scrolled}
	onfocusin={reveal}
	{@attach wheel}
	style:--step="{2 * SNAP * view.z}px"
	style:--ox="{ox}px"
	style:--oy="{oy}px"
>
	<div class="world" style:transform="translate({ox}px, {oy}px) scale({view.z})">
		<div
			class="surface"
			data-surface={kept || undefined}
			style:left="{-EDGE - place * wide}px"
			style:top="{-EDGE}px"
			style:width="{sheet.tabs!.length * wide}px"
			style:height="{wide}px"
		></div>
		{#each drawn as item (item.id)}
			{@const b = hands ? hands.boxOf(item) : item.box}
			{@const on = !!hands?.chosen.includes(item.id)}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex: it has one only as a button -->
			<div
				class="box"
				class:on
				class:off={item.field?.off}
				class:press={item.thing?.kind === 'move'}
				data-box={item.id}
				style:left="{b.x}px"
				style:top="{b.y}px"
				style:width="{b.w}px"
				style:height="{b.h}px"
				style:z-index={layer.get(item.id)}
				role={hands ? 'button' : undefined}
				tabindex={hands ? 0 : undefined}
				aria-pressed={hands ? on : undefined}
				aria-label={hands
					? t('{name}. Arrows move it, with Shift further, with Alt they size it.', {
							name: item.name
						})
					: undefined}
				onfocus={(e) => focused(e, item)}
			>
				<div class="content" inert={!!hands}><Placed {game} {sheet} {item} /></div>
				{#if hands && item.field?.off}
					<span class="why" data-tip={t('Its condition hides it in play')}>
						<Icon name="hidden" />
					</span>
				{/if}
				{#if on}
					{#each CORNERS as c (c)}<span class="corner {c}" data-corner={c}></span>{/each}
				{/if}
			</div>
		{/each}
		{#if hands?.net}
			{@const n = hands.net}
			<div
				class="net"
				style:left="{n.x}px"
				style:top="{n.y}px"
				style:width="{n.w}px"
				style:height="{n.h}px"
			></div>
		{/if}
		{#if hands?.ghost}
			{@const { box: g, name } = hands.ghost}
			<div
				class="box ghost"
				style:left="{g.x}px"
				style:top="{g.y}px"
				style:width="{g.w}px"
				style:height="{g.h}px"
			>
				<div class="content muted">{name}</div>
			</div>
		{/if}
	</div>
	{#if !items.length}
		<p class="muted">
			{hands ? t('Drag a field here from the list above.') : t('Nothing on this tab yet.')}
		</p>
	{/if}
	<Zoom
		z={view.z}
		front={game.front?.id === sheet.id}
		zoom={(z) => look(zoomAt(view, z))}
		fit={() => look(fit(boxes, w, h, MARGIN))}
		home={() => look(opening([], w, h, MARGIN))}
	/>
</div>

<style>
	.stage {
		position: relative;
		flex: 1 1 0;
		min-height: 120px;
		overflow: hidden;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.stage:not(.laying) {
		cursor: grab;
	}
	.panning,
	.panning .box {
		cursor: grabbing;
	}
	/* The step that boxes snap to, every second one, moving with the sheet. */
	.laying {
		background: radial-gradient(var(--dot) 1px, transparent 1.4px) calc(var(--ox) - var(--step) / 2)
			calc(var(--oy) - var(--step) / 2) / var(--step) var(--step);
	}
	.world {
		position: absolute;
		top: 0;
		left: 0;
		width: 0;
		height: 0;
		transform-origin: 0 0;
	}
	.surface {
		position: absolute;
		visibility: hidden;
		pointer-events: none;
	}
	.box {
		position: absolute;
		border: 1px solid var(--hair);
		border-radius: var(--corner);
		background: var(--paper);
		container-type: size;
	}
	.content {
		width: 100%;
		height: 100%;
		padding: 6px 10px;
		overflow: auto;
		cursor: auto;
		touch-action: pan-x pan-y;
	}
	.stage:not(.laying) .content {
		user-select: text;
		-webkit-user-select: text;
	}
	/* A box is narrow and tall where a row is wide, so the name stands over its value. */
	.content :global(.field > label) {
		flex: 0 0 100%;
		padding: 0;
	}
	.content :global(span.number) {
		text-align: left;
	}
	/* The number gives way before the + beside it is cut off. */
	.content :global(.stepper) {
		flex-shrink: 1;
		min-width: 0;
	}
	.content :global(.stepper > input) {
		flex-shrink: 1;
		min-width: 34px;
	}
	/* A small box is for its value: no room for bars, nor for buttons beside a number. */
	@container (max-width: 130px) {
		.content {
			padding: 4px 6px;
			scrollbar-width: none;
		}
		.content :global(.stepper > button) {
			display: none;
		}
		.content :global(.stepper),
		.content :global(.field .number) {
			flex: 1 1 0;
			min-width: 0;
		}
	}
	.press {
		border: 0;
		background: none;
	}
	.press .content {
		padding: 0;
	}
	.laying .box {
		border-color: var(--muted);
		cursor: move;
		touch-action: none;
	}
	.laying .press {
		border: 1px solid transparent;
	}
	.off .content {
		opacity: 0.4;
	}
	.why {
		position: absolute;
		top: 4px;
		right: 4px;
		color: var(--muted);
	}
	.why :global(svg) {
		width: 14px;
		height: 14px;
	}
	.laying .on {
		border-color: var(--red);
		outline: 1px solid var(--red);
		outline-offset: 0;
	}
	.corner {
		position: absolute;
		width: 9px;
		height: 9px;
		border: 1px solid var(--red);
		background: var(--paper);
	}
	/* Easier to take hold of than it looks. */
	.corner::before {
		position: absolute;
		inset: -5px;
		content: '';
	}
	@media (pointer: coarse) {
		.corner::before {
			inset: -14px;
		}
	}
	.nw,
	.ne {
		top: -5px;
	}
	.sw,
	.se {
		bottom: -5px;
	}
	.nw,
	.sw {
		left: -5px;
	}
	.ne,
	.se {
		right: -5px;
	}
	.nw,
	.se {
		cursor: nwse-resize;
	}
	.ne,
	.sw {
		cursor: nesw-resize;
	}
	.net {
		position: absolute;
		z-index: 100000;
		border: 1px solid var(--red);
		background: var(--red-soft);
		opacity: 0.5;
		pointer-events: none;
	}
	.ghost {
		z-index: 100000;
		border: 1px dashed var(--red);
		opacity: 0.85;
		pointer-events: none;
	}
	p {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 16px;
		text-align: center;
		pointer-events: none;
	}
</style>
