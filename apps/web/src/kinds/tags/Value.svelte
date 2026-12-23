<script lang="ts">
	import { valueOf } from '../../../worker/fields';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';

	let { field, id }: ValueProps = $props();
</script>

<Shown {id} text={(valueOf(field) as string[]).join(', ')} />
