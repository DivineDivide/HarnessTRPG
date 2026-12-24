<script lang="ts">
	import type { ViewRow } from '../../../worker/protocol';
	import Icon from '../../Icon.svelte';
	import { follow } from '../../pointer';
	import { t } from '../../text';
	import type { Place } from './table';

	/** What is done to a whole row: dragged by it, moved by its arrow keys, or by its menu. */
	let {
		game,
		thing,
		field,
		row,
		at,
		all,
		id,
		name,
		ondrag,
		move
	}: Place & {
		row: ViewRow;
		at: number;
		all: number;
		id: string;
		name: string;
		/** Where the pointer is while it is dragged; null once it lets go, with whether it lands. */
		ondrag: (e: PointerEvent | null, land: boolean) => void;
		move: (to: number) => void;
	} = $props();

	let button: HTMLButtonElement;
	let menu: HTMLElement;
	let open = $state(false);
	let place = $state('');
	let dragged = false;

	function press(e: PointerEvent) {
		dragged = false;
		if (e.button) return;
		let landed = false;
		const on = {
			move: (m: PointerEvent) => {
				dragged = true;
				ondrag(m, false);
			},
			up: () => {
				landed = true;
				ondrag(null, true);
			},
			end: () => landed || ondrag(null, false)
		};
		follow(e, on, e.pointerType !== 'mouse');
	}

	function keys(e: KeyboardEvent) {
		const to = { ArrowUp: at - 1, ArrowDown: at + 1 }[e.key];
		if (to === undefined || open) return;
		e.preventDefault();
		e.stopPropagation();
		if (to >= 0 && to < all) move(to);
	}

	function toggling(e: ToggleEvent) {
		open = e.newState === 'open';
		const r = button.getBoundingClientRect();
		const { clientWidth: w, clientHeight: h } = document.documentElement;
		const up = h - r.bottom < 200 && r.top > h - r.bottom;
		place = [
			up ? `bottom:${h - r.top}px` : `top:${r.bottom}px`,
			r.left > w / 2 ? `right:${w - r.right}px` : `left:${r.left}px`
		].join(';');
	}

	function act(what: () => void) {
		menu.hidePopover();
		button.focus();
		what();
	}

	function walk(e: KeyboardEvent) {
		const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (!step) return;
		e.preventDefault();
		e.stopPropagation();
		const items = [...menu.querySelectorAll('button')];
		const next = items.indexOf(document.activeElement as HTMLButtonElement) + step;
		items[(next + items.length) % items.length].focus();
	}

	const on = $derived({ id: thing.id, field: field.id, row: row.id });
</script>

<button
	bind:this={button}
	{id}
	type="button"
	class="handle"
	class:linked={row.follows}
	aria-label={name ? t('Row {row}', { row: name }) : t('Row {n}', { n: at + 1 })}
	aria-haspopup="menu"
	aria-expanded={open}
	data-handle={row.id}
	data-tip={t('Drag to move, press for more.')}
	onpointerdown={press}
	onkeydown={keys}
	oncontextmenu={(e) => e.preventDefault()}
	popovertarget="{id}-menu"
	onclick={(e) => dragged && e.preventDefault()}
>
	<Icon name={row.follows ? 'bind' : 'grip'} />
</button>
<div
	bind:this={menu}
	id="{id}-menu"
	class="menu"
	role="menu"
	tabindex="-1"
	popover="auto"
	style={place}
	onbeforetoggle={toggling}
	ontoggle={() => open && menu.querySelector('button')?.focus()}
	onkeydown={walk}
>
	{#if open}
		{#if at > 0}
			<button type="button" role="menuitem" onclick={() => act(() => move(at - 1))}>
				<Icon name="forward" />{t('Move up')}
			</button>
		{/if}
		{#if at < all - 1}
			<button type="button" role="menuitem" onclick={() => act(() => move(at + 1))}>
				<Icon name="backward" />{t('Move down')}
			</button>
		{/if}
		{#if row.follows}
			<button
				type="button"
				role="menuitem"
				onclick={() => act(() => game.send({ t: 'unfollow', ...on }))}
			>
				<Icon name="unbind" />{t('Stop following its source')}
			</button>
		{/if}
		<button
			type="button"
			role="menuitem"
			onclick={() => act(() => game.send({ t: 'removeRow', ...on }))}
		>
			<Icon name="bin" />{t('Remove')}
		</button>
	{/if}
</div>

<style>
	.handle {
		display: grid;
		flex: none;
		place-items: center;
		width: 24px;
		min-height: var(--hit);
		color: var(--muted);
		cursor: grab;
		/* A swipe over it still scrolls: only a finger that rests first drags the row. */
		touch-action: pan-x pan-y;
		user-select: none;
		-webkit-user-select: none;
	}
	.linked {
		color: var(--red);
	}
	.handle :global(svg) {
		width: 14px;
		height: 14px;
	}
	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 4px 0;
		border: var(--edge);
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 14px 30px -12px rgb(0 0 0 / 0.5);
	}
	.menu button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: var(--hit);
		padding: 3px 14px 3px 10px;
	}
	.menu button:focus-visible {
		outline: none;
		background: var(--ink);
		color: var(--paper);
	}
	.menu :global(svg) {
		width: 16px;
		height: 16px;
	}
	@media (hover: hover) {
		.menu button:hover {
			background: var(--soft);
		}
		.menu button:focus-visible {
			background: var(--ink);
		}
	}
</style>
