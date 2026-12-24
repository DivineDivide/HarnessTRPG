<script lang="ts">
	import { curAt, curFor, fullness } from 'engine/bar';
	import { valueOf, type Resource } from '../../../worker/fields';
	import { readNumber } from '../../../worker/kinds/typed';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import { Typed } from '../typed.svelte';

	/** A number with a most in the room a cell has: 7/10 to type in, over its bar. */
	let { game, thing, field, id }: ValueProps = $props();

	const { cur, max } = $derived(valueOf(field) as Resource);
	const read = (text: string, was: string): Resource => {
		const old = readNumber(was, 0) ?? { n: cur, max };
		const to = readNumber(text, old.n) ?? old;
		return { cur: to.n, max: to.max ?? old.max ?? max };
	};
	const written = (r: Resource) => `${r.cur}/${r.max}`;
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => written({ cur, max }),
		(text, was) => {
			try {
				return written(read(text, was));
			} catch {
				return was;
			}
		}
	);
	/** What the bar shows: a number half typed leaves it where it was. */
	const shown = $derived.by(() => {
		const to = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(typed.draft);
		return to ? { cur: Number(to[1]), max: Number(to[2]) } : { cur, max };
	});
	let dragging = $state(false);

	type Press = PointerEvent & { currentTarget: HTMLElement };
	function drag(e: Press) {
		const r = e.currentTarget.getBoundingClientRect();
		typed.draft = written({ cur: curAt(e.clientX - r.left, r.width, max), max });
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
		const to = curFor(e.key, shown.cur, max);
		if (to === undefined) return;
		e.preventDefault();
		e.stopPropagation();
		typed.begin();
		typed.draft = written({ cur: to, max });
		typed.commit();
	}
</script>

{#snippet bar()}
	<span class="rail"><span style:width="{fullness(shown)}%"></span></span>
{/snippet}

<div class="points">
	{#if thing.edit}
		<input
			{id}
			autocomplete="off"
			aria-label={field.label}
			data-tip={t('7 sets it. −7 or +7 changes it. 7/10 makes it 7 of 10.')}
			bind:value={typed.draft}
			onfocus={(e) => {
				typed.begin();
				e.currentTarget.select();
			}}
			onblur={typed.commit}
			onkeydown={(e) => {
				if (e.key === 'Escape') typed.cancel();
				if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
			}}
		/>
		<span
			class="bar"
			class:dragging
			role="slider"
			tabindex="0"
			aria-label={t('Bar of {field}', { field: field.label })}
			aria-valuemin={0}
			aria-valuemax={max}
			aria-valuenow={shown.cur}
			onpointerdown={press}
			onpointermove={(e) => dragging && drag(e)}
			onpointerup={() => release(typed.commit)}
			onpointercancel={() => release(typed.cancel)}
			onkeydown={key}
		>
			{@render bar()}
		</span>
	{:else}
		<span {id} class="text">{written({ cur, max })}</span>
		<span class="bar">{@render bar()}</span>
	{/if}
</div>

<style>
	.points {
		flex: 1 1 0;
		min-width: 0;
	}
	input,
	.text {
		display: block;
		padding: calc((var(--hit) - 1lh) / 2) 6px 0;
		font-variant-numeric: tabular-nums;
	}
	input {
		min-height: calc(var(--hit) - 4px);
		border-color: transparent;
	}
	.bar {
		display: block;
		padding: 3px 6px 6px;
	}
	/* Drawn thin, and pressed with some room around it. A swipe down still scrolls. */
	[role='slider'] {
		cursor: pointer;
		touch-action: pan-y;
	}
	.rail {
		display: block;
		height: 6px;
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
