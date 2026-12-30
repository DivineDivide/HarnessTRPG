<script lang="ts">
	import Icon from './Icon.svelte';
	import { shortcut, shortcuts, written } from './shortcuts.svelte';
	import { t } from './text';

	let open = $state(false);
	$effect(() => shortcut({ keys: '?', does: t('Show this list'), run: () => (open = !open) }));

	/** A shortcut joins its keys by +, so the key + itself is told apart here. */
	const key = (keys: string) => (keys.endsWith('+') ? '+' : written(keys));
	/** A line for each, though + is there twice: with the Shift that types it, and without. */
	const lines = $derived(
		[...shortcuts]
			.filter((s) => s.does)
			.map((s) => ({ does: s.does, key: key(s.keys) }))
			.filter((a, i, all) => i === all.findIndex((b) => a.does === b.does && a.key === b.key))
	);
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
				{#each lines as s (s.does + s.key)}
					<dt>{s.does}</dt>
					<dd>{s.key}</dd>
				{/each}
				<dt>{t('Go through the tree, fold and unfold')}</dt>
				<dd>↑↓←→</dd>
				<dt>{t('Move the selected token or icon')}</dt>
				<dd>↑↓←→</dd>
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
