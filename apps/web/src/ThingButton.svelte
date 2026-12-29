<script lang="ts">
	import { CELL } from './desk.svelte';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import { KIND_LABEL } from './icons';
	import { follow } from './pointer';
	import { t } from './text';
	import type { ViewThing } from '../worker/protocol';

	let {
		game,
		thing,
		look,
		tray,
		tip,
		onstep
	}: {
		game: Game;
		thing: ViewThing;
		look: 'row' | 'icon' | 'token';
		/** The scene whose tray this token lies in. */
		tray?: string;
		/** Said in place of its kind and owner, where something else matters more. */
		tip?: string;
		/** Moves this icon among those beside it. */
		onstep?: (by: -1 | 1) => void;
	} = $props();

	const on = $derived(game.selected?.id === thing.id);
	const hidden = $derived(!!game.me.gm && thing.seen !== undefined && thing.seen !== 'all');
	/** A piece named "♔ king" is drawn as its first word; a longer word needs an icon. */
	const glyph = $derived.by(() => {
		const word = thing.name.split(' ')[0];
		return [...word].length <= 2 ? word : '';
	});
	const about = $derived(
		[
			t(KIND_LABEL[thing.kind]),
			thing.owner && game.nameOf(thing.owner),
			hidden && t('hidden'),
			thing.marked && t('marked')
		]
			.filter(Boolean)
			.join(', ')
	);
	const called = $derived(thing.marked ? t('{thing}, marked', { thing: thing.name }) : thing.name);
	const line = $derived(look === 'icon' ? game.carried?.land?.gap?.line : undefined);
	let touched = false;

	function down(e: PointerEvent) {
		touched = e.pointerType !== 'mouse';
		if (e.button || !thing.parent) return;
		const box = (e.currentTarget as Element).getBoundingClientRect();
		const at = { x: (e.clientX - box.left) / CELL, y: (e.clientY - box.top) / CELL };
		const hold = look === 'token' && !tray ? at : undefined;
		const move = (m: PointerEvent) => game.carry(thing, m.clientX, m.clientY, hold);
		follow(
			e,
			{ move, up: () => game.drop(), end: () => game.letGo() },
			touched && look !== 'token'
		);
	}

	// A keyboard's Enter opens (it has no click count), and so does a second tap.
	function click(e: MouseEvent) {
		if (e.detail === 0 || (touched && (on || game.desk.narrow))) game.open(thing.id);
		else game.desk.select(thing.id);
		// Safari gives a pressed button no focus, and the arrow keys need it.
		if (look === 'token') (e.currentTarget as HTMLElement).focus({ preventScroll: true });
	}

	const STEPS: Record<string, [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1]
	};

	/** On a token, Space selects, and the arrows move what is selected; so they do an icon. */
	function keys(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (look === 'icon') {
			const [by] = STEPS[e.key] ?? [0];
			if (!by || !on || !thing.take || !onstep) return;
			e.preventDefault();
			return onstep(by as -1 | 1);
		}
		if (look !== 'token') return;
		const step = on && thing.take && STEPS[e.key];
		if (e.key === ' ') game.desk.select(thing.id);
		else if (!step) return;
		else if (!tray) game.tokens.step(thing, ...step);
		else if (!e.repeat) {
			game.tokens.follow = thing.id;
			game.send({ t: 'move', id: thing.id, to: tray });
		}
		e.preventDefault();
	}
	const stand = () => look === 'token' && !tray && game.tokens.stand(thing);

	function followed(el: HTMLElement) {
		if (look !== 'token' || tray || game.tokens.follow !== thing.id) return;
		game.tokens.follow = '';
		el.focus();
	}
</script>

<button
	class="thing {look}"
	class:on
	class:over={game.carried?.over === thing.id}
	class:before={line?.id === thing.id && line.side === 'before'}
	class:after={line?.id === thing.id && line.side === 'after'}
	class:hidden
	class:person={thing.kind === 'character'}
	class:mine={thing.owner === game.me.id}
	class:glyph={look === 'token' && glyph && !thing.picture}
	aria-current={on}
	aria-label={look === 'token' ? called : undefined}
	data-tip={tip ?? (look === 'token' ? `${thing.name} (${about})` : about)}
	data-drop={thing.id}
	onpointerdown={down}
	onclick={click}
	onkeydown={keys}
	onkeyup={stand}
	onblur={stand}
	{@attach followed}
	ondblclick={() => game.open(thing.id)}
>
	<span class="mark">
		{#if look !== 'row' && thing.picture}
			<img src={thing.picture} alt="" draggable="false" referrerpolicy="no-referrer" />
		{:else if look === 'token' && glyph}
			{glyph}
		{:else if look === 'token' && thing.kind === 'character'}
			<b class="names">{[...thing.name][0]}</b>
		{:else}
			<Icon name={thing.kind} />
		{/if}
	</span>
	{#if look !== 'token' || tray || (thing.kind === 'character' && !glyph)}
		<span class="name">{thing.name}</span>
	{/if}
	{#if thing.marked && look === 'row'}<Icon name="mark" />{/if}
	{#if hidden && look === 'row'}<Icon name="hidden" />{/if}
</button>

<style>
	.thing {
		display: flex;
		align-items: center;
		line-height: 1.2;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.mark {
		display: grid;
		flex: none;
		place-items: center;
	}
	img {
		object-fit: cover;
		pointer-events: none;
	}
	.hidden {
		color: var(--muted);
	}
	.row,
	.icon {
		touch-action: pan-y;
	}
	@media (hover: hover) {
		.row:hover,
		.icon:hover {
			background: var(--soft);
		}
	}
	.row.on,
	.icon.on {
		background: var(--bar);
		color: var(--on-bar);
	}
	.row.over,
	.icon.over {
		background: var(--red-soft);
		color: var(--ink);
		box-shadow: inset 0 0 0 2px var(--red);
	}
	.row {
		flex: 1;
		gap: 8px;
		min-height: calc(var(--hit) - 2px);
		padding: 3px 8px 3px 6px;
	}
	.row .name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row > :global(svg) {
		width: 14px;
		height: 14px;
	}
	.icon {
		flex-direction: column;
		gap: 5px;
		padding: 10px 4px 8px;
		text-align: center;
	}
	.icon .name {
		overflow-wrap: anywhere;
	}
	.icon.before {
		box-shadow: -3px 0 0 var(--red);
	}
	.icon.after {
		box-shadow: 3px 0 0 var(--red);
	}
	.icon img,
	.icon :global(svg.icon) {
		width: 34px;
		height: 34px;
		stroke-width: 1.2;
	}
	.token {
		position: relative;
		justify-content: center;
		width: 100%;
		height: 100%;
		color: var(--ink);
		touch-action: none;
	}
	/* A big one is a small one with this much more; SceneMap says how many squares it covers. */
	.token {
		--more: calc((var(--across, 1) - 1) * 48px);
	}
	.token .mark {
		width: calc(32px + var(--more));
		height: calc(32px + var(--more));
		overflow: hidden;
		border: 1px solid var(--ink);
		background: var(--paper);
	}
	.token .mark :global(svg) {
		width: calc(18px + var(--more) / 2);
		height: calc(18px + var(--more) / 2);
	}
	.token.person .mark {
		width: calc(36px + var(--more));
		height: calc(36px + var(--more));
		border-radius: var(--face-corner);
		background: var(--ink);
		color: var(--paper);
	}
	.token.mine .mark {
		border-color: var(--red);
	}
	.token.person.mine .mark {
		background: var(--red);
	}
	.token b {
		font-size: calc(20px + var(--more) / 2);
	}
	.token img {
		width: 100%;
		height: 100%;
	}
	.token .name {
		position: absolute;
		top: calc(100% - 5px);
		left: 50%;
		max-width: calc(90px + var(--more));
		padding: 0 4px;
		overflow: hidden;
		background: var(--paper);
		font-size: 13px;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
		transform: translateX(-50%);
		pointer-events: none;
	}
	/* A piece has no disc of its own, and its pale edge reads on a dark square. */
	.token.glyph .mark {
		width: 100%;
		height: 100%;
		border: 0;
		background: none;
		color: var(--ink);
		font-size: calc(36px + var(--more));
		-webkit-text-stroke: 3px var(--paper);
		paint-order: stroke fill;
	}
	.token.hidden .mark {
		border-style: dashed;
		opacity: 0.75;
	}
	@media (hover: hover) {
		.token:hover .mark {
			box-shadow: 0 0 0 2px var(--dot);
		}
	}
	.token.on .mark {
		box-shadow:
			0 0 0 2px var(--paper),
			0 0 0 4px var(--ink);
	}
	.token.over .mark {
		box-shadow: 0 0 0 4px var(--red);
	}
</style>
