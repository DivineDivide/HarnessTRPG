<script lang="ts">
	import { readNumber } from '../../../worker/kinds/typed';
	import type { ValueProps } from '..';
	import { Typed } from '../typed.svelte';

	/** A cell of text or of a number, as tall as what is typed in it. */
	let { game, thing, field, id, text }: ValueProps & { text: string } = $props();

	const number = $derived(field.kind === 'number');
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => text,
		(to, was) => {
			if (!number) return to;
			try {
				return String(readNumber(to, Number(was) || 0)?.n ?? to);
			} catch {
				return to;
			}
		}
	);
</script>

<textarea
	{id}
	class:number
	rows="1"
	aria-label={field.label}
	autocomplete="off"
	inputmode={number ? 'text' : undefined}
	bind:value={typed.draft}
	onfocus={(e) => {
		typed.begin();
		if (number) e.currentTarget.select();
	}}
	onblur={typed.commit}
	onkeydown={(e) => {
		if (e.isComposing) return;
		if (e.key === 'Escape') {
			typed.draft = text;
			e.currentTarget.blur();
		} else if (e.key === 'Enter' && !(e.shiftKey && !number)) {
			e.preventDefault();
			e.currentTarget.blur();
		}
	}}></textarea>

<style>
	textarea {
		flex: 1 1 0;
		min-width: 0;
		min-height: var(--hit);
		max-height: 40vh;
		padding: calc((var(--hit) - 1lh) / 2) 6px;
		overflow: auto;
		border-color: transparent;
		border-radius: 0;
	}
	.number {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
</style>
