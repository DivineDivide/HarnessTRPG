<script lang="ts">
	import ClockKeys from './ClockKeys.svelte';
	import type { Game } from './game.svelte';
	import { t } from './text';

	let { game }: { game: Game } = $props();

	const STAYS_MS = 7000;
	let held = $state(false);
	const { conn } = $derived(game);

	// Closes by itself, but never under someone's pointer or focus.
	$effect(() => {
		if (!game.notice || held) return;
		const timer = setTimeout(() => (game.notice = null), STAYS_MS);
		return () => clearTimeout(timer);
	});
</script>

<!-- Here since this part is there whichever panes are open. -->
<ClockKeys {game} />

{#if conn.status === 'offline'}
	<div class="toast" role="status">
		{conn.unsent
			? t('Offline · {n} unsent. They go once the room is back.', { n: conn.unsent })
			: t('Offline. Coming back…')}
	</div>
{:else if game.notice}
	{#key game.notice.n}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<div
			class="toast"
			role="alert"
			onpointerenter={() => (held = true)}
			onpointerleave={() => (held = false)}
			onfocusin={() => (held = true)}
			onfocusout={() => (held = false)}
		>
			{game.notice.text}
			<button
				class="btn"
				onclick={() => {
					held = false;
					game.notice = null;
				}}
			>
				{t('OK')}
			</button>
		</div>
	{/key}
{/if}

<style>
	.toast {
		position: fixed;
		z-index: 20;
		bottom: 16px;
		left: 50%;
		display: flex;
		align-items: center;
		gap: 14px;
		width: max-content;
		max-width: calc(100vw - 32px);
		min-height: 44px;
		padding: 8px 8px 8px 16px;
		background: var(--bar);
		color: var(--on-bar);
		transform: translateX(-50%);
	}
	[role='status'] {
		padding-right: 16px;
	}
</style>
