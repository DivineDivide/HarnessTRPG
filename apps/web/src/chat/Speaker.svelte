<script lang="ts">
	import type { LogEntry } from '../../worker/protocol';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { language } from '../language.svelte';
	import { t, told } from '../text';

	/** Whose lines follow: a face in their colour, their name, whom it was for, and when. */
	let { game, line }: { game: Game; line: LogEntry } = $props();

	const name = $derived(told(line.as ?? line.who));
	const tint = $derived(line.by ? game.together.tint(line.by) : 'var(--muted)');
	const time = $derived(
		new Date(line.at).toLocaleTimeString(language.dates, {
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		})
	);
</script>

<span class="face" style:background={tint} style:border-color={tint} aria-hidden="true">
	{[...name][0]}
</span>
<p>
	<b class:names={line.as}>{name}</b>
	{#if line.as}<small>{told(line.who)}</small>{/if}
	{#if line.to}
		<small class="to"><Icon name="lock" />{t('to {who} only', { who: told(line.to) })}</small>
	{/if}
	<time>{time}</time>
</p>

<style>
	.face {
		color: #fff;
	}
	p {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 6px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	b {
		min-width: 0;
	}
	small,
	time {
		color: var(--muted);
		font-size: 12px;
	}
	time {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
	}
	.to :global(svg) {
		width: 12px;
		height: 12px;
		margin-right: 3px;
		vertical-align: -1.5px;
	}
</style>
