<script lang="ts">
	let { id, text, number = false }: { id: string; text: string; number?: boolean } = $props();
</script>

<span {id} class="value" class:number>{text}</span>

<style>
	span {
		flex: 4 1 0;
		padding: calc((var(--hit) - 1lh) / 2) 6px;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.number {
		flex: none;
		width: 58px;
		font-size: 17px;
		font-weight: 600;
		text-align: right;
	}
</style>
