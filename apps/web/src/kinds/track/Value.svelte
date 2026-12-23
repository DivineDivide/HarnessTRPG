<script lang="ts">
	import { valueOf } from '../../../worker/fields';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';

	let { field, id }: ValueProps = $props();
	const boxes = $derived(valueOf(field) as boolean[]);
</script>

<Shown {id} text="{boxes.filter(Boolean).length}/{boxes.length}" />
