<script lang="ts">
	import { markdown, markdownLists, setPick, type Tables } from 'engine/markdown';
	import { mount, unmount, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import Select from '../../Select.svelte';

	let {
		text,
		tables = () => undefined,
		change
	}: {
		text: string;
		/** The tables its lists may name. */
		tables?: Tables;
		/** Takes the text with something picked from a list in it. Without it nothing is picked. */
		change?: (text: string) => void;
	} = $props();

	const uid = $props.id();
	/** The engine escapes all that is typed. */
	const drawn = $derived(
		change ? markdownLists(text, tables) : { html: markdown(text, tables), offered: null }
	);
	const html = $derived(drawn.html.trim());
	/** The list just picked from, which the text's redrawing would take the focus from. */
	let picked = '';

	/** What stands at a place in the text; a list goes on following its table while it is there. */
	const listAt = (id: string, at: number) => {
		const here = $derived(drawn.offered?.get(at) ?? { blank: '', value: '', choices: [] });
		const names = $derived([...new Set([...here.choices, here.value])].filter(Boolean));
		return {
			id,
			get label() {
				return here.blank === '…' ? here.choices.join(' / ') : here.blank;
			},
			get value() {
				return here.value;
			},
			get options() {
				return [
					{ value: '', label: here.blank },
					...names.map((name) => ({ value: name, label: name }))
				];
			},
			onpick(value: string) {
				picked = id;
				change!(setPick(text, at, value));
			}
		};
	};

	/** The engine leaves a place for each list. */
	const lists: Attachment<HTMLElement> = (el) => {
		const mounted = [...el.querySelectorAll<HTMLElement>('.pick')].map((target) => {
			const at = Number(target.dataset.at);
			return untrack(() => mount(Select, { target, props: listAt(`${uid}-${at}`, at) }));
		});
		if (picked) document.getElementById(picked)?.focus();
		picked = '';
		return () => mounted.forEach((list) => void unmount(list));
	};
</script>

<!-- Made anew for each text, so that its lists are swapped after it is drawn, never before. -->
{#key html}<div class="md" {@attach lists}>{@html html}</div>{/key}

<style>
	.md {
		overflow-wrap: anywhere;
	}
	.md :global(:is(p, ul, ol, blockquote, pre, table, h1, h2, h3, h4) + *) {
		margin-top: 0.5em;
	}
	.md :global(:is(h1, h2, h3, h4)) {
		padding: 0;
		border: 0;
		font-size: 1.1em;
	}
	.md :global(h1) {
		font-size: 1.4em;
	}
	.md :global(h2) {
		font-size: 1.2em;
	}
	.md :global(:is(ul, ol)) {
		padding-left: 1.4em;
		list-style: disc;
	}
	.md :global(ol) {
		list-style: decimal;
	}
	.md :global(:is(li > ul, li > ol)) {
		margin: 0;
	}
	/* Meant, so it shows even where the letters have no italic of their own. */
	.md :global(em) {
		font-synthesis-style: auto;
	}
	.md :global(blockquote) {
		margin: 0;
		padding-left: 10px;
		border-left: 2px solid var(--rule);
	}
	.md :global(:is(code, pre)) {
		background: var(--soft);
		font-family: ui-monospace, Menlo, Consolas, monospace;
		font-size: 0.9em;
	}
	.md :global(pre) {
		margin: 0;
		padding: 6px 8px;
		overflow-x: auto;
	}
	.md :global(hr) {
		border: 0;
		border-top: 1px solid var(--rule);
	}
	.md :global(img) {
		max-width: 100%;
		max-height: var(--room, none);
		vertical-align: middle;
	}
	.md :global(table) {
		border-collapse: collapse;
	}
	.md :global(:is(th, td)) {
		padding: 2px 8px;
		border: 1px solid var(--hair);
		text-align: left;
	}
	/* A list stands in its line as a word does. */
	.md :global(.pick) {
		display: inline-block;
		max-width: 100%;
		vertical-align: baseline;
	}
	.md :global(.pick .select) {
		min-height: 0;
		padding: 0 4px;
		border-color: var(--red);
	}
	@media (pointer: coarse) {
		.md :global(.pick .select) {
			min-height: 32px;
		}
	}
</style>
