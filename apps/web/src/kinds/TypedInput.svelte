<script lang="ts">
	import type { Typed } from './typed.svelte';

	let {
		typed,
		id,
		placeholder = '',
		tip,
		number = false
	}: { typed: Typed; id: string; placeholder?: string; tip?: string; number?: boolean } = $props();
</script>

<input
	{id}
	class:number
	autocomplete="off"
	{placeholder}
	data-tip={tip}
	bind:value={typed.draft}
	onfocus={(e) => {
		typed.begin();
		e.currentTarget.select();
	}}
	onblur={typed.commit}
	onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
/>

<style>
	input {
		flex: 4 1 0;
	}
	.number {
		flex: none;
		width: 58px;
		font-size: 17px;
		font-weight: 600;
		text-align: right;
	}
</style>
