<script lang="ts">
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';
	import { KIND_LABEL } from './icons';
	import { follow } from './pointer';
	import { t } from './text';
	import type { ViewThing } from '../worker/protocol';

	let { game, thing, look }: { game: Game; thing: ViewThing; look: 'row' | 'icon' | 'token' } =
		$props();

	const on = $derived(game.selected?.id === thing.id);
	const hidden = $derived(!!game.me.gm && thing.seen !== undefined && thing.seen !== 'all');
	/** A piece named "♔ king" is drawn as its first word; a longer word needs an icon. */
	const glyph = $derived.by(() => {
		const word = thing.name.split(' ')[0];
		return [...word].length <= 2 ? word : '';
	});
	const about = $derived(
		[t(KIND_LABEL[thing.kind]), thing.owner && game.nameOf(thing.owner), hidden && t('hidden')]
			.filter(Boolean)
			.join(', ')
	);
	let touched = false;

	function down(e: PointerEvent) {
		touched = e.pointerType !== 'mouse';
		if (e.button || !thing.parent) return;
		const move = (m: PointerEvent) => game.carry(thing, m.clientX, m.clientY);
		follow(
			e,
			{ move, up: () => game.drop(), end: () => (game.carried = null) },
			touched && look !== 'token'
		);
	}

	// A keyboard's Enter opens (it has no click count), and so does a second tap.
	function click(e: MouseEvent) {
		if (e.detail === 0 || (touched && (on || game.desk.narrow))) game.open(thing.id);
		else game.desk.select(thing.id);
	}
</script>

<button
	class="thing {look}"
	class:on
	class:over={game.carried?.over === thing.id}
	class:hidden
	class:person={thing.kind === 'character'}
	class:mine={thing.owner === game.me.id}
	class:glyph={look === 'token' && glyph && !thing.picture}
	aria-current={on}
	aria-label={look === 'token' ? thing.name : undefined}
	data-tip={look === 'token' ? `${thing.name} (${about})` : about}
	data-drop={thing.id}
	onpointerdown={down}
	onclick={click}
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
	{#if look !== 'token' || (thing.kind === 'character' && !glyph)}
		<span class="name">{thing.name}</span>
	{/if}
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
	.token .mark {
		width: 32px;
		height: 32px;
		overflow: hidden;
		border: 1px solid var(--ink);
		background: var(--paper);
	}
	.token.person .mark {
		width: 36px;
		height: 36px;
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
		font-size: 20px;
	}
	.token img {
		width: 100%;
		height: 100%;
	}
	.token .name {
		position: absolute;
		top: calc(100% - 5px);
		left: 50%;
		max-width: 90px;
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
		font-size: 36px;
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
