<script module lang="ts">
	export const order = 10;
</script>

<script lang="ts">
	import RoomDetail from '../RoomDetail.svelte';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();
</script>

{#if thing.kind === 'room'}<RoomDetail {game} />{/if}
