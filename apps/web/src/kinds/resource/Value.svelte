<script module lang="ts">
	export const wide = true;
</script>

<script lang="ts">
	import { curAt, curFor, fullness } from 'engine/bar';
	import { plainName } from 'engine/markdown';
	import { valueOf, type Resource } from '../../../worker/fields';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import Stepper from '../Stepper.svelte';
	import { Typed, willBe } from '../typed.svelte';

	type Press = PointerEvent & { currentTarget: HTMLElement };

	let { game, thing, field, id }: ValueProps = $props();
	const { cur, max } = $derived(valueOf(field) as Resource);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => String(cur),
		willBe
	);
	const shown = $derived(Number(willBe(typed.draft, String(cur))) || 0);
	const name = $derived(plainName(field.label));
	let dragging = $state(false);

	function drag(e: Press) {
		const r = e.currentTarget.getBoundingClientRect();
		typed.draft = String(curAt(e.clientX - r.left, r.width, max));
	}

	function press(e: Press) {
		if (e.button) return;
		// Takes the focus first: a number being typed is sent before this one begins.
		e.currentTarget.focus();
		e.currentTarget.setPointerCapture(e.pointerId);
		dragging = true;
		typed.begin();
		drag(e);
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
	<Stepper {typed} {id} {name} tip={t('7 sets it. −7 or +7 changes it. 7/10 makes it 7 of 10.')}>
		{@render most()}
	</Stepper>
{:else}
	<Shown {id} text={String(cur)} number />
	{@render most()}
{/if}
{#if field.bar !== false}
	{#if thing.edit}
		<span
			class="bar"
			class:dragging
			role="slider"
			tabindex="0"
			aria-label={t('Bar of {field}', { field: name })}
			aria-valuemin={0}
			aria-valuemax={max}
			aria-valuenow={shown}
			onpointerdown={press}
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
	@media (prefers-reduced-motion: reduce) {
		.rail span {
			transition: none;
		}
	}
</style>
