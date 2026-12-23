<script lang="ts">
	import Icon from '../Icon.svelte';
	import { t } from '../text';

	let { z, zoom, fit }: { z: number; zoom: (to: number) => void; fit: () => void } = $props();
</script>

<div class="zoom" role="group" aria-label={t('Zoom')}>
	<button aria-label={t('Zoom out')} data-tip={t('Zoom out')} onclick={() => zoom(z / 1.25)}>
		<Icon name="minus" />
	</button>
	<button data-tip={t('Back to 100%')} onclick={() => zoom(1)}>{Math.round(z * 100)}%</button>
	<button aria-label={t('Zoom in')} data-tip={t('Zoom in')} onclick={() => zoom(z * 1.25)}>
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
