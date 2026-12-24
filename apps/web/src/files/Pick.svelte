<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A button that picks a file, for whoever has nothing to drop one with. */
	let {
		pick,
		disabled = false,
		children
	}: { pick: (files: File[]) => void; disabled?: boolean; children: Snippet } = $props();

	const EXCEL = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
	let picker: HTMLInputElement;
</script>

<button type="button" class="btn" {disabled} onclick={() => picker.click()}>
	{@render children()}
</button>
<input
	bind:this={picker}
	type="file"
	accept=".json,application/json,{EXCEL}"
	hidden
	onchange={(e) => {
		// A list of its own, since the next line empties the browser's: without that line the same
		// file, mended, could not be picked again.
		pick([...(e.currentTarget.files ?? [])]);
		e.currentTarget.value = '';
	}}
/>
