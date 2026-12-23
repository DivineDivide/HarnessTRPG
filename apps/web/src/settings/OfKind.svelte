<script module lang="ts">
	export const order = 30;
</script>

<script lang="ts">
	import { SETTINGS } from '../kinds';
	import type { SettingsProps } from '.';

	let { game, thing, field }: SettingsProps = $props();
	const Own = $derived(SETTINGS[field.kind]?.default);
</script>

{#if Own}<Own {game} {thing} {field} />{/if}
