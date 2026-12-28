<script lang="ts">
	import type { Part } from '../../worker/older';
	import Icon from '../Icon.svelte';
	import type { IconName } from '../icons';
	import { t, told } from '../text';
	import type { Line } from './bag';

	/** What a file becomes, a line for each kind of thing, with a mark where some stays behind. */
	let { lines, open = $bindable() }: { lines: Line[]; open: Part | undefined } = $props();

	const uid = $props.id();
	/** How many of a list a hint shows. Pressed, the line shows all. */
	const HINTED = 5;
	const icon = (part: Part): IconName =>
		part === 'template' ? 'copy' : part === 'rest' ? 'file' : part;
	const brief = ([a, b, ...more]: string[]) =>
		more.length > 1
			? t('{a}, {b} and {n} more', { a, b, n: more.length })
			: [a, b, ...more].filter(Boolean).join(', ');
	const hint = ({ left }: Line) =>
		[
			t('What stays behind'),
			...left.slice(0, HINTED).map(told),
			...(left.length > HINTED ? [t('{n} more', { n: left.length - HINTED })] : [])
		].join('\n');
</script>

{#snippet what({ part, text, names }: Line)}
	<Icon name={icon(part)} />
	<b>{text}</b>
	<span class="names">{brief(names)}</span>
{/snippet}

<ul class="lines">
	{#each lines as line (line.part)}
		{@const { part, names, left } = line}
		<li data-part={part}>
			{#if left.length}
				<button
					class="one"
					aria-expanded={open === part}
					aria-controls="{uid}-{part}"
					data-tip={open === part ? undefined : hint(line)}
					onclick={() => (open = open === part ? undefined : part)}
				>
					{@render what(line)}
					<span class="alert" role="img" aria-label={t('What stays behind')}>
						<Icon name="alert" />
					</span>
				</button>
				<div id="{uid}-{part}" class="left" hidden={open !== part}>
					<h3>{t('What stays behind')}</h3>
					<ul>
						{#each left as words, i (i)}<li>{told(words)}</li>{/each}
					</ul>
				</div>
			{:else}
				<div class="one" data-tip={names.length > 3 ? names.join(', ') : undefined}>
					{@render what(line)}
				</div>
			{/if}
		</li>
	{/each}
</ul>

<style>
	.lines {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.lines > li + li {
		border-top: 1px solid var(--hair);
	}
	.one {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: var(--hit);
		color: inherit;
		font: inherit;
		font-size: 17px;
		text-align: left;
	}
	.one > :global(svg) {
		flex: none;
		width: 18px;
		height: 18px;
		color: var(--muted);
	}
	b {
		flex: none;
	}
	.names {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--muted);
		font-size: var(--size);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.alert {
		display: flex;
		flex: none;
	}
	.alert :global(svg) {
		width: 22px;
		height: 22px;
		fill: var(--alert);
		stroke: var(--on-alert);
	}
	.left {
		padding: 0 0 10px 28px;
	}
	h3 {
		font-size: var(--size);
	}
	.left ul {
		padding-left: 18px;
		list-style: disc;
	}
	.left li {
		margin-bottom: 4px;
		overflow-wrap: anywhere;
	}
	@media (hover: hover) {
		button.one:hover {
			background: var(--soft);
		}
	}
</style>
