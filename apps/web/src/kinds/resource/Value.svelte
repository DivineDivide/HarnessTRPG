<script module lang="ts">
	export const wide = true;
</script>

<script lang="ts">
	import { curAt, curFor, fullness } from 'engine/bar';
	import { plainName } from 'engine/markdown';
	import { valueOf, type Resource } from '../../../worker/fields';
	import { follow } from '../../pointer';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import Stepper from '../Stepper.svelte';
	import { Typed, willBe } from '../typed.svelte';

	let { game, thing, field, id }: ValueProps = $props();
	const { cur, max } = $derived(valueOf(field) as Resource);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => String(cur),
		willBe
	);
	const shown = $derived(Number(willBe(typed.draft, String(cur))) || 0);
	const name = $derived(plainName(field.label));
	let slider = $state<HTMLElement>();
	let dragging = $state(false);

	function drag(e: PointerEvent) {
		const r = slider!.getBoundingClientRect();
		typed.draft = String(curAt(e.clientX - r.left, r.width, max));
	}

	function press(e: PointerEvent) {
		// Takes the focus first: a number being typed is sent before this one begins.
		slider!.focus();
		slider!.setPointerCapture(e.pointerId);
		dragging = true;
		typed.begin();
		drag(e);
	}

	/** On a number that lies over its bar, a press that moves drags the bar, and any other types. */
	function pressOver(e: PointerEvent) {
		if (e.button || !(e.target as Element).matches('input:not(:focus)')) return;
		const { top, bottom } = slider?.getBoundingClientRect() ?? { top: 0, bottom: 0 };
		if (e.clientY < top || e.clientY > bottom) return;
		follow(e, { move: (m) => dragging || press(m) });
	}

	function release(end: () => void) {
		if (dragging) end();
		dragging = false;
	}

	function key(e: KeyboardEvent) {
		const to = curFor(e.key, shown, max);
		if (to === undefined) return;
		e.preventDefault();
		e.stopPropagation();
		typed.step(to - shown);
	}
</script>

{#snippet most()}<span class="muted of">{t('of {max}', { max })}</span>{/snippet}
{#snippet bar()}
	<span class="rail"><span style:width="{fullness({ cur: shown, max })}%"></span></span>
{/snippet}

{#if thing.edit}
	<!-- svelte-ignore a11y_no_static_element_interactions: the bar does by key what this does by hand -->
	<div class="line" onpointerdown={pressOver}>
		<Stepper {typed} {id} {name} tip={t('7 sets it. −7 or +7 changes it. 7/10 makes it 7 of 10.')}>
			{@render most()}
		</Stepper>
	</div>
{:else}
	<Shown {id} text={String(cur)} number />
	{@render most()}
{/if}
{#if field.bar !== false}
	{#if thing.edit}
		<span
			class="bar"
			class:dragging
			bind:this={slider}
			role="slider"
			tabindex="0"
			aria-label={t('Bar of {field}', { field: name })}
			aria-valuemin={0}
			aria-valuemax={max}
			aria-valuenow={shown}
			onpointerdown={(e) => e.button || press(e)}
			onpointermove={(e) => dragging && drag(e)}
			onpointerup={() => release(typed.commit)}
			onpointercancel={() => release(typed.cancel)}
			onkeydown={key}
		>
			{@render bar()}
		</span>
	{:else}
		<span class="bar">{@render bar()}</span>
	{/if}
{/if}

<style>
	.line {
		display: contents;
	}
	.of {
		flex: none;
		padding: calc((var(--hit) - 1lh) / 2) 0;
	}
	.bar {
		flex: none;
		order: 1;
		width: 100%;
		padding: 3px 0 6px;
	}
	/* Drawn thin, and pressed with some room around it. A swipe down still scrolls. */
	[role='slider'] {
		margin-bottom: -3px;
		padding: 6px 0 9px;
		cursor: pointer;
		touch-action: pan-y;
	}
	.rail {
		display: block;
		height: 7px;
		border: 1px solid var(--ink);
	}
	.rail span {
		display: block;
		height: 100%;
		background: var(--ink);
		transition: width 0.2s;
	}
	.dragging .rail span {
		transition: none;
	}
	@media (pointer: coarse) {
		.rail {
			height: 14px;
		}
	}
	/* Placed on a sheet: a name of many lines gives way, and so does a wide place to type. */
	@container gauge (min-height: 0) {
		:global(div.gauge label) {
			max-height: max(1lh, round(down, 100cqh - var(--hit) - var(--below), 1lh));
			overflow: hidden;
		}
		:global(div.gauge .stepper) {
			flex-shrink: 1;
		}
		:global(div.gauge .stepper > input) {
			flex-shrink: 1;
			min-width: 34px;
		}
	}
	@container gauge (height < calc(1lh + 1.4em)) {
		:global(div.gauge label) {
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
	/*
	 * In a box too low for both, the bar fills the box and lies behind the number. Its full part is
	 * faint, for the number to be read on it, and has a strong edge below.
	 */
	@container gauge (height < 1lh) {
		:global(div.gauge > .field) {
			--name-size: clamp(11px, 100cqh - var(--hit), 1em);
			position: absolute;
			z-index: 0;
			inset: 0;
			align-content: center;
			align-items: center;
			outline-offset: -2px;
			pointer-events: none;
		}
		:global(div.gauge .field > label) {
			max-height: none;
			color: inherit;
			font-size: var(--name-size);
			line-height: 1.2;
		}
		:global(div.gauge .stepper) {
			height: 100%;
			max-height: var(--hit);
		}
		:global(div.gauge.named .stepper) {
			height: calc(100% - 1.2 * var(--name-size));
		}
		:global(div.gauge .stepper > :is(button, input)) {
			max-height: 100%;
			pointer-events: auto;
			touch-action: pan-y;
		}
		:global(div.gauge .stepper > input) {
			min-height: 0;
			height: 100%;
		}
		:global(div.gauge .stepper > input:not(:focus)) {
			border-color: transparent;
		}
		:global(div.gauge .field > .number),
		.of {
			padding-block: 0;
			color: inherit;
		}
		/* What someone else is typing, which stands below a field where there is a below. */
		:global(div.gauge .field > .typing) {
			inset: auto 0 0 auto;
		}
		.bar {
			position: absolute;
			z-index: -1;
			inset: 0;
			margin: 0;
			padding: 0;
			outline-offset: -2px;
			pointer-events: auto;
		}
		.rail {
			height: 100%;
			overflow: hidden;
			border: 0;
			border-radius: var(--corner);
		}
		.rail span {
			background: color-mix(in srgb, var(--ink) 20%, var(--paper));
			box-shadow: inset 0 -3px var(--ink);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.rail span {
			transition: none;
		}
	}
</style>
