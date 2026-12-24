<script lang="ts">
	import Icon from '../Icon.svelte';
	import { t } from '../text';

	let {
		label,
		at,
		count,
		flip
	}: { label: string; at: number; count: number; flip: (by: number) => void } = $props();
</script>

<span class="pages" role="group" aria-label={t('Pages of {field}', { field: label })}>
	<button
		type="button"
		class="quiet"
		disabled={at === 0}
		aria-label={t('Page before')}
		onclick={() => flip(-1)}
	>
		<span class="turned"><Icon name="fold" /></span>
	</button>
	<span aria-live="polite">{t('{n} of {all}', { n: at + 1, all: count })}</span>
	<button
		type="button"
		class="quiet"
		disabled={at === count - 1}
		aria-label={t('Next page')}
		onclick={() => flip(1)}
	>
		<Icon name="fold" />
	</button>
</span>

<style>
	.pages {
		display: flex;
		align-items: center;
		gap: 2px;
		color: var(--muted);
	}
	.turned {
		display: grid;
		rotate: 180deg;
	}
</style>
