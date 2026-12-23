<script lang="ts">
	import { tick } from 'svelte';

	// One hint for the whole page: it shows what an element's data-tip says.
	const WAIT_MS = 450;
	const GAP = 6;

	let tip: HTMLElement;
	let text = $state('');
	let over: HTMLElement | null = null;
	let described: HTMLElement | null = null;
	let timer: ReturnType<typeof setTimeout>;

	const find = (e: Event) => (e.target as Element).closest?.<HTMLElement>('[data-tip]') ?? null;

	function hide() {
		clearTimeout(timer);
		over = null;
		described?.removeAttribute('aria-describedby');
		if (tip.matches(':popover-open')) tip.hidePopover();
	}

	async function show(el: HTMLElement) {
		if (!el.isConnected || !el.dataset.tip) return;
		text = el.dataset.tip;
		await tick();
		tip.showPopover();
		described = el;
		if (el.ariaLabel !== text) el.setAttribute('aria-describedby', 'tip');
		const r = el.getBoundingClientRect();
		const { clientWidth, clientHeight } = document.documentElement;
		const left = r.left + (r.width - tip.offsetWidth) / 2;
		// Above a line being typed on, where it hides no answer.
		const above = el.matches('input') || r.bottom + GAP + tip.offsetHeight > clientHeight;
		tip.style.left = `${Math.max(GAP, Math.min(left, clientWidth - tip.offsetWidth - GAP))}px`;
		tip.style.top = `${above ? r.top - tip.offsetHeight - GAP : r.bottom + GAP}px`;
	}

	function pointer(e: PointerEvent) {
		if (e.pointerType !== 'mouse') return;
		const el = e.buttons ? null : find(e);
		if (el === over) return;
		hide();
		over = el;
		if (el) timer = setTimeout(show, WAIT_MS, el);
	}

	function focus(e: FocusEvent) {
		const el = find(e);
		if (el?.matches(':focus-visible')) void show(el);
	}
</script>

<svelte:document
	onpointerover={pointer}
	onpointerdowncapture={hide}
	onfocusin={focus}
	onfocusout={hide}
	onkeydown={(e) => e.key === 'Escape' && hide()}
/>
<svelte:window onscrollcapture={hide} />

<div bind:this={tip} id="tip" class="tip" role="tooltip" popover="manual">{text}</div>

<style>
	.tip {
		position: fixed;
		inset: auto;
		width: max-content;
		max-width: 260px;
		margin: 0;
		padding: 4px 8px;
		border: 0;
		background: var(--bar);
		color: var(--on-bar);
		font-size: 14px;
		pointer-events: none;
	}
</style>
