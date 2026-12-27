<script lang="ts">
	import Icon from './Icon.svelte';
	import { shortcut, shortcuts, written } from './shortcuts.svelte';
	import { t } from './text';

	let open = $state(false);
	$effect(() => shortcut({ keys: '?', does: t('Show this list'), run: () => (open = !open) }));
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = false)} />

<button
	class="quiet"
	aria-label={t('Shortcuts')}
	data-tip="{t('Shortcuts')} (?)"
	onclick={() => (open = true)}
>
	<Icon name="keys" />
</button>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="shade" onclick={(e) => e.target === e.currentTarget && (open = false)}>
		<div class="card" role="dialog" aria-modal="true" aria-label={t('Shortcuts')}>
			<header>
				<h2>{t('Shortcuts')}</h2>
				<!-- svelte-ignore a11y_autofocus -->
				<button class="quiet" aria-label={t('Close')} autofocus onclick={() => (open = false)}>
					<Icon name="close" />
				</button>
			</header>
			<dl>
				{#each [...shortcuts].filter((s) => s.does) as s (s)}
					<dt>{s.does}</dt>
					<dd>{written(s.keys)}</dd>
				{/each}
				<dt>{t('Leave the text box')}</dt>
				<dd>{written('esc')}</dd>
			</dl>
		</div>
	</div>
{/if}

<style>
	.shade {
		position: fixed;
		z-index: 40;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 16px;
		background: rgb(0 0 0 / 0.4);
	}
	.card {
		width: min(380px, 100%);
		max-height: 100%;
		overflow: auto;
		border: var(--edge);
		background: var(--paper);
	}
	header {
		display: flex;
		align-items: center;
		padding: 12px 10px 12px 20px;
		border-bottom: 1px solid var(--rule);
	}
	h2 {
		flex: 1;
		font-size: 24px;
	}
	dl {
		display: grid;
		grid-template-columns: 1fr auto;
		padding: 8px 20px 16px;
	}
	dt,
	dd {
		margin: 0;
		padding: 7px 0;
		border-bottom: 1px solid var(--hair);
	}
	dd {
		padding-left: 20px;
		font-weight: 700;
		text-align: right;
	}
</style>
