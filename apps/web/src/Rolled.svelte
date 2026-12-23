<script lang="ts">
	import type { LogEntry } from '../worker/protocol';

	let { entry }: { entry: LogEntry } = $props();

	/** BCDice writes "(1D100<=50) → 23 → Special": what was asked, then how it came out. */
	const [ask, ...out] = $derived(entry.text.split(' → '));
</script>

<span>{entry.who}: {ask}{out.length ? ' → ' : ''}</span>
{#if out.length}<b class="names">{out.join(' → ')}</b>{/if}

<style>
	b {
		display: block;
		font-size: 20px;
	}
</style>
