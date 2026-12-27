<script lang="ts">
	import type { ValueProps } from '..';

	/** The rows on the tree as a list, the picked one in bold. */
	let { field, id }: ValueProps = $props();
</script>

<ul {id} class="value">
	{#each field.nodes ?? [] as node (node.id)}
		<li aria-current={node.id === field.value || undefined}>{node.name || '—'}</li>
	{:else}
		<li>—</li>
	{/each}
</ul>

<style>
	ul {
		flex: 4 1 0;
		margin: 0;
		padding: calc((var(--hit) - 1lh) / 2) 6px;
		list-style: none;
		overflow-wrap: anywhere;
	}
	[aria-current] {
		font-weight: 700;
	}
</style>
