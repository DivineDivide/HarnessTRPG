<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import Icon from '../Icon.svelte';
	import { t } from '../text';

	let {
		title,
		close,
		children,
		foot
	}: { title: string; close: () => void; children: Snippet; foot: Snippet } = $props();

	const REACHED = 'button:not(:disabled), a[href], input:not([hidden]), summary, [tabindex="0"]';

	/** Holds the focus while it is open, and gives it back to what had it. */
	const held: Attachment<HTMLElement> = (card) => {
		const had = document.activeElement as HTMLElement | null;
		card.focus();
		return () => had?.focus();
	};

	function keydown(e: KeyboardEvent & { currentTarget: HTMLElement }) {
		// A list open inside closes first, by itself.
		if (e.key === 'Escape' && !e.currentTarget.querySelector(':popover-open')) close();
		if (e.key !== 'Tab') return e.stopPropagation();
		const all = [...e.currentTarget.querySelectorAll<HTMLElement>(REACHED)];
		const [first, last] = [all[0], all.at(-1)];
		const at = document.activeElement;
		const past = e.shiftKey ? at === first || at === e.currentTarget : at === last;
		if (!past) return;
		e.preventDefault();
		(e.shiftKey ? last : first)?.focus();
	}
</script>

<div class="shade">
	<div
		class="card"
		role="dialog"
		aria-modal="true"
		aria-label={title}
		tabindex="-1"
		onkeydown={keydown}
		{@attach held}
	>
		<header>
			<h2>{title}</h2>
			<button class="quiet" aria-label={t('Close')} onclick={close}><Icon name="close" /></button>
		</header>
		<div class="in">{@render children()}</div>
		<footer>{@render foot()}</footer>
	</div>
</div>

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
		display: flex;
		flex-direction: column;
		width: min(560px, 100%);
		max-height: calc(100dvh - 32px);
		border: var(--edge);
		background: var(--paper);
		outline: none;
	}
	header {
		display: flex;
		flex: none;
		align-items: center;
		padding: 12px 10px 12px 20px;
		border-bottom: 1px solid var(--rule);
	}
	h2 {
		flex: 1;
		font-size: 24px;
		overflow-wrap: anywhere;
	}
	.in {
		flex: 1;
		padding: 14px 20px;
		overflow: auto;
	}
	footer {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		padding: 12px 20px;
		border-top: 1px solid var(--rule);
	}
</style>
