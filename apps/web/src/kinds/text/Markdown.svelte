<script lang="ts">
	import { markdown, setPick } from 'engine/markdown';
	import { mount, unmount } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import Select from '../../Select.svelte';

	let {
		text,
		change
	}: {
		text: string;
		/** Takes the text with something picked from a list in it. Without it nothing is picked. */
		change?: (text: string) => void;
	} = $props();

	const uid = $props.id();
	/** The engine escapes all that is typed. A list named after a table is shown as typed. */
	const html = $derived(markdown(text, change && (() => undefined)).trim());
	/** The list just picked from, which the text's redrawing would take the focus from. */
	let picked = '';

	/** The engine draws the browser's own lists. The site's take their place before they are seen. */
	const lists: Attachment<HTMLElement> = (el) => {
		const mounted = [...el.querySelectorAll<HTMLSelectElement>('.pick > select')].map((own) => {
			const at = Number(own.dataset.at);
			const id = `${uid}-${at}`;
			const choices = new Map([...own.options].map((o) => [o.value, o.text]));
			const target = own.parentElement!;
			own.remove();
			return mount(Select, {
				target,
				props: {
					id,
					value: own.value,
					options: [...choices].map(([value, label]) => ({ value, label })),
					onpick: (value) => {
						picked = id;
						change!(setPick(text, at, value));
					}
				}
			});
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
