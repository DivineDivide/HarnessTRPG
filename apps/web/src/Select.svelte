<script lang="ts" module>
	import type { IconName } from './icons';

	export interface Option {
		value: string;
		label: string;
		icon?: IconName;
		/** How far in it stands, for a list that is a tree. */
		depth?: number;
	}
</script>

<script lang="ts">
	import Icon from './Icon.svelte';
	import { byLetters } from './pick';

	let {
		id,
		label,
		options,
		value,
		onpick
	}: {
		/** The button's, for its label. */
		id: string;
		/** What it is called where no label stands beside it. */
		label?: string;
		options: Option[];
		value: string | undefined;
		onpick: (value: string) => void;
	} = $props();

	const HEIGHT = 340;
	const TYPING_MS = 700;

	let button: HTMLButtonElement;
	let list: HTMLElement;
	let open = $state(false);
	let at = $state(0);
	let place = $state('');
	let typed = '';
	let last = 0;
	const current = $derived(options.findIndex((o) => o.value === value));

	function toggling(e: ToggleEvent) {
		open = e.newState === 'open';
		if (!open) return;
		at = Math.max(0, current);
		const r = button.getBoundingClientRect();
		const { clientWidth: w, clientHeight: h } = document.documentElement;
		const up = h - r.bottom < HEIGHT && r.top > h - r.bottom;
		place = [
			`min-width:${r.width}px`,
			`max-height:${Math.min(HEIGHT, (up ? r.top : h - r.bottom) - 8)}px`,
			up ? `bottom:${h - r.top - 1}px` : `top:${r.bottom - 1}px`,
			r.left > w / 2 ? `right:${w - r.right}px` : `left:${r.left}px`
		].join(';');
	}

	const reveal = () => list.children[at]?.scrollIntoView({ block: 'nearest' });
	$effect(() => {
		if (open) reveal();
	});

	function pick(o: Option | undefined) {
		list.hidePopover();
		button.focus();
		if (o && o.value !== value) onpick(o.value);
	}

	function keys(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		const end = options.length - 1;
		const go = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: end }[e.key];
		const now = performance.now();
		const midWord = typed !== '' && now - last < TYPING_MS;
		if (e.key === 'Tab') {
			if (open) pick(options[at]);
		} else if (go !== undefined) {
			e.preventDefault();
			if (open) at = Math.min(end, Math.max(0, go));
			else button.click();
		} else if (e.key === 'Enter' || (e.key === ' ' && !midWord)) {
			e.preventDefault();
			if (open) pick(options[at]);
			else button.click();
		} else if (e.key.length === 1) {
			e.preventDefault();
			if (!open) button.click();
			typed = midWord ? typed + e.key : e.key;
			last = now;
			at = byLetters(
				options.map((o) => o.label),
				typed,
				at
			);
		}
	}
</script>

<button
	bind:this={button}
	{id}
	type="button"
	class="select"
	class:open
	role="combobox"
	aria-label={label}
	aria-haspopup="listbox"
	aria-expanded={open}
	aria-controls="{id}-list"
	aria-activedescendant={open ? `${id}-${at}` : undefined}
	popovertarget="{id}-list"
	onkeydown={keys}
	onkeyup={(e) => e.key === ' ' && e.preventDefault()}
>
	<span>{options[current]?.label ?? ''}</span>
	<Icon name="down" />
</button>
<div
	bind:this={list}
	id="{id}-list"
	class="list"
	role="listbox"
	popover="auto"
	style={place}
	onbeforetoggle={toggling}
	ontoggle={() => open && reveal()}
>
	{#each open ? options : [] as o, i (o.value)}
		<button
			id="{id}-{i}"
			type="button"
			role="option"
			tabindex="-1"
			aria-selected={i === current}
			class:at={i === at}
			style:padding-left="{10 + (o.depth ?? 0) * 14}px"
			onpointermove={() => (at = i)}
			onclick={() => pick(o)}
		>
			{#if o.icon}<Icon name={o.icon} />{/if}
			<span>{o.label}</span>
			{#if i === current}<Icon name="check" />{/if}
		</button>
	{/each}
</div>

<style>
	.select {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-height: var(--hit);
		padding: 3px 6px;
		border-bottom: 1px solid var(--hair);
	}
	.select:hover {
		background: var(--soft);
	}
	.open {
		border-color: var(--ink);
		background: var(--soft);
	}
	span {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.select :global(svg) {
		width: 12px;
		height: 12px;
		color: var(--muted);
	}
	.list {
		position: fixed;
		inset: auto;
		max-width: min(360px, calc(100vw - 16px));
		margin: 0;
		padding: 4px 0;
		overflow: auto;
		overscroll-behavior: contain;
		border: var(--edge);
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 14px 30px -12px rgb(0 0 0 / 0.5);
	}
	.list button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: var(--hit);
		padding: 3px 10px;
	}
	.list :global(svg) {
		width: 16px;
		height: 16px;
	}
	.list .at {
		background: var(--ink);
		color: var(--paper);
	}
</style>
