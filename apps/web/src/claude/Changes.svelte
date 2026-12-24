<script lang="ts">
	import type { Ask } from '../../worker/protocol';
	import { t, told } from '../text';

	/** What someone asked their Claude for, and what it would change. */
	let { ask }: { ask: Ask } = $props();
</script>

{#if ask.asked}<blockquote>{ask.asked}</blockquote>{/if}
{#if ask.lines.length > 5}
	<p class="muted">{t('{n} changes', { n: ask.lines.length })}</p>
{/if}
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<ul tabindex="0" aria-label={t('What would change')}>
	{#each ask.lines as line, i (i)}<li>{told(line)}</li>{/each}
</ul>

<style>
	blockquote {
		margin: 0 0 8px;
		padding-left: 10px;
		border-left: 2px solid var(--hair);
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	p {
		margin: 0 0 4px;
	}
	ul {
		display: grid;
		gap: 4px;
		max-height: min(240px, 40dvh);
		margin: 0 0 12px;
		overflow-y: auto;
	}
	li {
		overflow-wrap: anywhere;
	}
	li + li {
		padding-top: 4px;
		border-top: 1px solid var(--hair);
	}
</style>
