<script lang="ts">
	import { HOW } from '../../worker/drawn';
	import type { Line } from '../../worker/protocol';
	import type { Game } from '../game.svelte';
	import { t, told } from '../text';
	import Action from './Action.svelte';
	import Die from './Die.svelte';
	import { drawnOf } from './lines';
	import Told from './Told.svelte';

	/** One roll: whose, its dice, what they came to, and what that changed. */
	let { game, line, still }: { game: Game; line: Line; still?: boolean } = $props();

	/** More dice than this are drawn small. */
	const MANY = 12;
	/** A result of more letters is words, and no number to shout. */
	const SHORT = 6;

	const roll = $derived(drawnOf(line));
	const percent = $derived(roll.faces.length === 1 && roll.faces[0][0] === 100);
	const minus = (s: string) => s.replace(/^-(?=\d)/, '−');
	const out = $derived(minus(roll.out ?? ''));
	const how = $derived(roll.word ? told(roll.word) : roll.how && t(HOW[roll.how]));
</script>

{#if roll.hidden}
	<div class="came">
		<span class="dice"><Die /><Die /></span>
		<span class="muted">{t('rolls in secret')}</span>
	</div>
{:else}
	<div class="what">
		{#if roll.title}
			{#each roll.title as words, i (i)}
				{#if i}<span class="muted">·</span>{/if}<span><Told {game} {words} {still} /></span>
			{/each}
		{:else if roll.ask}
			<small class="muted">{roll.ask}</small>
		{/if}
		{#if roll.secret}<small class="muted">{t('secret')}</small>{/if}
	</div>
	<div class="came">
		{#if percent}
			<span class="percent">
				<u></u>
				{#if roll.need}
					<s style:width="{Math.min(100, roll.need)}%"></s>
					<small style:left="{Math.min(94, Math.max(4, roll.need))}%">{roll.need}</small>
				{/if}
				<i style:left="{roll.faces[0][1]}%"></i>
			</span>
		{:else}
			<span class="dice" class:many={roll.faces.length > MANY}>
				{#each roll.faces as face, i (i)}<Die {face} />{/each}
				{#if roll.more}<span class="muted">{t('and {n} more', { n: roll.more })}</span>{/if}
				{#if roll.plus}
					<span class="muted">{roll.plus > 0 ? '+' : '−'} {Math.abs(roll.plus)}</span>
				{/if}
			</span>
		{/if}
		<span class="out names" class:long={out.length > SHORT}>
			{out}
			{#if how}<b class="how {roll.how}">{how}</b>{/if}
		</span>
	</div>
{/if}
{#each roll.did ?? [] as words, i (i)}<Action {game} {words} {still} />{/each}

<style>
	.what {
		display: flex;
		flex-wrap: wrap;
		gap: 0 6px;
		align-items: baseline;
		font-size: 0.95em;
	}
	small {
		font-size: 12px;
		overflow-wrap: anywhere;
	}
	.came {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 36px;
	}
	/* Words that don't fit beside their dice stand under them. */
	.came:has(.long) {
		flex-wrap: wrap;
	}
	.dice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
	}
	.many {
		--die: 20px;
	}
	.out {
		display: grid;
		flex: none;
		justify-items: end;
		gap: 4px;
		font-size: 27px;
		font-variant-numeric: lining-nums tabular-nums;
		line-height: 1;
	}
	.long {
		flex: 0 1 auto;
		min-width: 0;
		font-size: 17px;
		margin-left: auto;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}
	.how {
		padding: 2px 8px;
		border: 1px solid var(--ink);
		font: 700 12px/1.3 var(--text);
	}
	.success {
		background: var(--ink);
		color: var(--paper);
	}
	.failure {
		border-color: var(--muted);
		color: var(--muted);
	}
	.critical {
		border-color: var(--red);
		background: var(--red);
		color: var(--on-red);
	}
	.fumble {
		border-color: var(--red);
		color: var(--red);
	}
	/* From 1 to 100: what it had to stay under, and where it came. */
	.percent {
		position: relative;
		flex: 1;
		min-width: 110px;
		height: 30px;
	}
	.percent > * {
		position: absolute;
	}
	u,
	s {
		top: 11px;
		height: 8px;
	}
	u {
		right: 0;
		left: 0;
		border: 1px solid var(--hair);
		background: var(--soft);
	}
	s {
		left: 0;
		background: var(--rule);
		opacity: 0.55;
	}
	i {
		top: 5px;
		width: 3px;
		height: 20px;
		margin-left: -1px;
		background: var(--ink);
	}
	.percent small {
		top: 19px;
		color: var(--muted);
		font-size: 11px;
		line-height: 1;
		transform: translateX(-50%);
	}
</style>
