<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ENDING } from './save';

	/**
	 * A button that picks a file, for whoever has nothing to drop one with. With nothing to say on it
	 * there is no button, and `open` alone opens the picker.
	 */
	let {
		pick,
		disabled = false,
		children
	}: { pick: (files: File[]) => void; disabled?: boolean; children?: Snippet } = $props();

	/** A phone knows no such ending, and only lets one be picked as a file of any kind. */
	const OURS = `${ENDING},application/octet-stream`;
	const EXCEL = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
	let picker: HTMLInputElement;
	export const open = () => picker.click();
</script>

{#if children}
	<button type="button" class="btn" {disabled} onclick={open}>
		{@render children()}
	</button>
{/if}
<input
	bind:this={picker}
	type="file"
	accept="{OURS},.json,application/json,{EXCEL}"
	hidden
	onchange={(e) => {
		// A list of its own, since the next line empties the browser's: without that line the same
		// file, mended, could not be picked again.
		pick([...(e.currentTarget.files ?? [])]);
		e.currentTarget.value = '';
	}}
/>
