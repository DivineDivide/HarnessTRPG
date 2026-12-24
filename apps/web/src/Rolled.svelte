<script lang="ts">
	import type { LogEntry } from '../worker/protocol';
	import type { Said } from '../worker/say';
	import { t, told } from './text';

	let { entry }: { entry: LogEntry } = $props();

	/** What a Move's dice were, and beside them what its rules did. */
	const both = $derived(
		typeof entry.text === 'object' && entry.text.p === '{roll} · {did}' ? entry.text.v! : null
	);
	const words = (x: string | number | Said) => told(typeof x === 'number' ? String(x) : x);
	/** BCDice writes "(1D100<=50) → 23 → Special": what was asked, then how it came out. */
	const [ask, ...out] = $derived(words(both?.roll ?? entry.text).split(' → '));
</script>

<span>{t('{who}: ', { who: entry.who })}{ask}{out.length ? ' → ' : ''}</span>
{#if out.length}<b class="names">{out.join(' → ')}</b>{/if}
{#if both}<span>{words(both.did)}</span>{/if}

<style>
	b {
		display: block;
		font-size: 20px;
	}
</style>
