<script lang="ts">
	import { PATHS, type IconName } from './icons';

	let { name }: { name: IconName } = $props();
</script>

<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
