<script lang="ts">
	import Icon from '../Icon.svelte';
	import { shortcut } from '../shortcuts.svelte';
	import { t } from '../text';

	let {
		z,
		front,
		zoom,
		fit,
		home
	}: {
		z: number;
		/** Whether its window is in front, where the keys go. */
		front: boolean;
		zoom: (to: number) => void;
		fit: () => void;
		home: () => void;
	} = $props();

	const into = () => zoom(z * 1.25);
	const out = () => zoom(z / 1.25);

	$effect(() => {
		if (!front) return;
		const nearer = { does: t('Zoom in'), run: into };
		const offs = [
			// Many keyboards type + with Shift, and = without it on the same key.
			{ keys: '+', ...nearer },
			{ keys: 'shift++', ...nearer },
			{ keys: '=', ...nearer },
			{ keys: '-', does: t('Zoom out'), run: out },
			{ keys: 'shift+1', does: t('See the whole tab'), run: fit },
			{ keys: 'shift+0', does: t("See the sheet's corner at 100%"), run: home }
		].map(shortcut);
		return () => offs.forEach((off) => off());
	});
</script>

<div class="zoom" role="group" aria-label={t('Zoom')}>
	<button aria-label={t('Zoom out')} data-tip={t('Zoom out')} onclick={out}>
		<Icon name="minus" />
	</button>
	<button data-tip={t('Back to 100%')} onclick={() => zoom(1)}>{Math.round(z * 100)}%</button>
	<button aria-label={t('Zoom in')} data-tip={t('Zoom in')} onclick={into}>
		<Icon name="plus" />
	</button>
	<button aria-label={t('See the whole tab')} data-tip={t('See the whole tab')} onclick={fit}>
		<Icon name="fit" />
	</button>
</div>

<style>
	.zoom {
		position: absolute;
		right: 8px;
		bottom: 8px;
		display: flex;
		border: 1px solid var(--hair);
		background: var(--paper);
		color: var(--muted);
	}
	button {
		display: grid;
		place-items: center;
		min-width: calc(var(--hit) - 4px);
		min-height: calc(var(--hit) - 4px);
		padding: 0 4px;
		font-size: 13px;
	}
	@media (hover: hover) {
		button:hover {
			background: var(--soft);
			color: var(--ink);
		}
	}
	.zoom :global(svg) {
		width: 12px;
		height: 12px;
		stroke-width: 2;
	}
</style>
