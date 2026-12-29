<script lang="ts">
	import Icon from '../../Icon.svelte';
	import { t } from '../../text';
	import { ICONS } from './icons';

	/** The site's own icons, to pick one from. */
	let {
		field,
		value,
		disabled,
		onpick
	}: {
		field: string;
		/** The address there now. */
		value: string;
		disabled: boolean;
		onpick: (address: string) => void;
	} = $props();

	const uid = $props.id();
	const WIDTH = 252;
	const HEIGHT = 170;

	let button: HTMLButtonElement;
	let panel: HTMLElement;
	let open = $state(false);
	let place = $state('');

	function toggling(e: ToggleEvent) {
		open = e.newState === 'open';
		if (!open) return;
		const r = button.getBoundingClientRect();
		const { clientWidth: w, clientHeight: h } = document.documentElement;
		const left = Math.max(8, Math.min(r.left, w - WIDTH - 8));
		const up = h - r.bottom < HEIGHT && r.top > h - r.bottom;
		place = `width:${WIDTH}px;left:${left}px;${up ? `bottom:${h - r.top}px` : `top:${r.bottom}px`}`;
	}

	function pick(address: string) {
		panel.hidePopover();
		if (address !== value) onpick(address);
	}
</script>

<button
	bind:this={button}
	type="button"
	class="quiet"
	{disabled}
	aria-label={t('Choose an icon for {field}', { field })}
	aria-haspopup="dialog"
	aria-expanded={open}
	data-tip={t('Choose an icon')}
	popovertarget="{uid}-icons"
>
	<Icon name="picture" />
</button>
<div
	bind:this={panel}
	id="{uid}-icons"
	class="panel"
	role="dialog"
	aria-label={t('Icons')}
	popover="auto"
	style={place}
	onbeforetoggle={toggling}
>
	{#each open ? ICONS : [] as { id, name, address } (id)}
		<button
			type="button"
			aria-label={t(name)}
			aria-pressed={address === value}
			data-tip={t(name)}
			onclick={() => pick(address)}
		>
			<img src={address} alt="" draggable="false" />
		</button>
	{/each}
</div>

<style>
	.panel {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 6px;
		border: var(--edge);
		background: var(--paper);
		box-shadow: 0 14px 30px -12px rgb(0 0 0 / 0.5);
	}
	.panel:popover-open {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 4px;
	}
	.panel button {
		display: grid;
		place-items: center;
		min-height: var(--hit);
		padding: 3px;
	}
	.panel button[aria-pressed='true'] {
		box-shadow: inset 0 0 0 2px var(--red);
	}
	@media (hover: hover) {
		.panel button:hover {
			background: var(--soft);
		}
	}
	.panel img {
		display: block;
		width: 40px;
		height: 40px;
	}
</style>
