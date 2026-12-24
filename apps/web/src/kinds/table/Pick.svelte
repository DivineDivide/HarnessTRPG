<script lang="ts">
	import Icon from '../../Icon.svelte';
	import { t } from '../../text';
	import type { Place } from './table';

	/** Finds a row of another table: a button, and the search it opens. */
	let {
		game,
		thing,
		field,
		column,
		id,
		label,
		text,
		add = false,
		onpick
	}: Place & {
		/** The choice column it is picked for; without one, a new row. */
		column?: string;
		id: string;
		label: string;
		/** What the button says. */
		text: string;
		add?: boolean;
		onpick: (row: string) => void;
	} = $props();

	const HEIGHT = 380;
	const PAUSE_MS = 150;

	let button: HTMLButtonElement;
	let panel: HTMLElement;
	let search = $state<HTMLInputElement>();
	let list = $state<HTMLElement>();
	let open = $state(false);
	let words = $state('');
	let at = $state(0);
	let place = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	const of = $derived(`${field.id} ${column ?? ''}`);
	const found = $derived(open && game.offers?.of === of ? game.offers.offers : undefined);
	const rows = $derived(found?.rows ?? []);

	function ask() {
		clearTimeout(timer);
		game.ask({
			t: 'offers',
			id: thing.id,
			field: field.id,
			text: words,
			...(column && { column })
		});
	}

	function toggling(e: ToggleEvent) {
		open = e.newState === 'open';
		clearTimeout(timer);
		if (!open) return;
		words = '';
		at = 0;
		// What an earlier search found is not this one's.
		game.offers = null;
		ask();
		const r = button.getBoundingClientRect();
		const { clientWidth: w, clientHeight: h } = document.documentElement;
		const up = h - r.bottom < HEIGHT && r.top > h - r.bottom;
		place = [
			`max-height:${Math.min(HEIGHT, (up ? r.top : h - r.bottom) - 8)}px`,
			up ? `bottom:${h - r.top - 1}px` : `top:${r.bottom - 1}px`,
			r.left > w / 2 ? `right:${Math.max(8, w - r.right)}px` : `left:${Math.max(8, r.left)}px`
		].join(';');
	}

	function typing() {
		at = 0;
		clearTimeout(timer);
		timer = setTimeout(ask, PAUSE_MS);
	}

	function pick(row: string | undefined) {
		if (!row) return;
		panel.hidePopover();
		button.focus();
		onpick(row);
	}

	function keys(e: KeyboardEvent) {
		if (e.isComposing) return;
		const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (step && rows.length) {
			at = (at + step + rows.length) % rows.length;
			list?.children[at]?.scrollIntoView({ block: 'nearest' });
		} else if (e.key === 'Enter') pick(rows[at]?.row);
		else return;
		e.preventDefault();
	}
</script>

<button
	bind:this={button}
	{id}
	type="button"
	class={add ? 'btn' : 'pick'}
	aria-label={add ? undefined : `${label}: ${text || t('nothing yet')}`}
	aria-haspopup="dialog"
	aria-expanded={open}
	popovertarget="{id}-from"
>
	{#if add}<Icon name="plus" />{/if}
	<span>{text || '—'}</span>
	{#if !add}<Icon name="down" />{/if}
</button>
<!-- Named for no field, so that nobody else is told what is searched for. -->
<div
	bind:this={panel}
	id="{id}-from"
	class="panel"
	role="dialog"
	aria-label={label}
	popover="auto"
	data-field=""
	style={place}
	onbeforetoggle={toggling}
	ontoggle={() => open && search?.focus()}
>
	{#if open}
		<input
			bind:this={search}
			bind:value={words}
			role="combobox"
			aria-label={t('Search')}
			aria-expanded="true"
			aria-controls="{id}-found"
			aria-activedescendant={rows.length ? `${id}-found-${at}` : undefined}
			placeholder={t('Search')}
			autocomplete="off"
			oninput={typing}
			onkeydown={keys}
		/>
		<div bind:this={list} id="{id}-found" class="found" role="listbox" aria-label={label}>
			{#each rows as r, i (r.row)}
				<button
					id="{id}-found-{i}"
					type="button"
					role="option"
					tabindex="-1"
					aria-selected={i === at}
					onpointermove={() => (at = i)}
					onclick={() => pick(r.row)}
				>
					<span>{r.name}</span>
					{#if r.rest}<small>{r.rest}</small>{/if}
				</button>
			{/each}
		</div>
		{#if found && !rows.length}
			<p class="muted">{t('Nothing fits.')}</p>
		{:else if found?.more}
			<p class="muted">{t('{n} more: type to find them.', { n: found.more })}</p>
		{/if}
	{/if}
</div>

<style>
	.pick {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: var(--hit);
		padding: 3px 6px;
		text-align: left;
	}
	.pick span {
		flex: 1;
		overflow-wrap: anywhere;
	}
	.pick :global(svg),
	.btn :global(svg) {
		width: 12px;
		height: 12px;
	}
	.panel {
		position: fixed;
		inset: auto;
		width: min(320px, calc(100vw - 16px));
		margin: 0;
		padding: 0;
		overflow: hidden;
		border: var(--edge);
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 14px 30px -12px rgb(0 0 0 / 0.5);
	}
	.panel:popover-open {
		display: flex;
		flex-direction: column;
	}
	.panel input {
		flex: none;
		padding: 6px 10px;
	}
	.found {
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}
	.found button {
		display: block;
		width: 100%;
		min-height: var(--hit);
		padding: 5px 10px;
		overflow-wrap: anywhere;
		text-align: left;
	}
	.found [aria-selected='true'] {
		background: var(--ink);
		color: var(--paper);
	}
	small {
		display: block;
		font-size: 13px;
		opacity: 0.75;
	}
	p {
		flex: none;
		margin: 0;
		padding: 6px 10px;
	}
</style>
