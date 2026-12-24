<script module lang="ts">
	export const order = 12;
</script>

<script lang="ts">
	import { name as server } from '../../../mcp/package.json';
	import Changes from '../claude/Changes.svelte';
	import { t } from '../text';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	const view = $derived(game.conn.view!);
	const ask = $derived(view.asks.find((a) => a.who === view.me.id));
	const link = $derived(game.key && `${location.origin}${location.pathname}#${game.key}`);
	const command = `claude mcp add harness-trpg -- npx -y ${server}`;
	let copied = $state('');

	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = text;
		setTimeout(() => (copied = ''), 1500);
	}
	function turnOff() {
		game.key = '';
		game.ask({ t: 'claude', on: false });
	}
</script>

{#snippet part(says: string, text: string)}
	<li>
		<span>{says}</span>
		<div class="copy">
			<code>{text}</code>
			<button class="btn" onclick={() => copy(text)}>
				{copied === text ? t('Copied') : t('Copy')}
			</button>
		</div>
	</li>
{/snippet}

{#if thing.kind === 'room'}
	<h3>{t('Your Claude')}</h3>
	{#if ask}
		<div class="asked">
			<b>
				{ask.came === 'applied'
					? t('A GM applied this')
					: ask.came === 'refused'
						? t('A GM turned this down')
						: t('Waits for a GM')}
			</b>
			<Changes {ask} />
			<button class="btn" onclick={() => game.ask({ t: 'withdraw', id: ask.id })}>
				{ask.came ? t('Put it away') : t('Take it back')}
			</button>
		</div>
	{/if}
	{#if link && view.claude}
		<ol>
			{@render part(t('Add the server to Claude, once'), command)}
			{@render part(t('Give Claude this link. It is shown only now, and it is yours alone.'), link)}
		</ol>
		<div class="buttons">
			<button class="btn main" onclick={() => (game.key = '')}>{t('Done')}</button>
			<button class="btn" onclick={turnOff}>{t('Turn it off')}</button>
		</div>
	{:else if view.claude}
		<div class="buttons">
			<button class="btn" onclick={turnOff}>{t('Turn it off')}</button>
			<button
				class="btn"
				data-tip={t('The link you gave Claude before stops working')}
				onclick={() => game.ask({ t: 'claude', on: true })}
			>
				{t('Make a new link')}
			</button>
		</div>
	{:else}
		<div class="buttons">
			<button class="btn" onclick={() => game.ask({ t: 'claude', on: true })}>
				{t('Let your Claude in')}
			</button>
		</div>
		<p class="muted">
			{view.me.gm
				? t('It sees what you see here, and changes it when you ask.')
				: t('It sees what you see here, and asks the GM before it changes anything.')}
		</p>
	{/if}
{/if}

<style>
	ol {
		display: grid;
		gap: 12px;
		margin: 0 0 12px;
		padding-left: 20px;
		list-style: decimal;
	}
	.copy {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 4px;
	}
	code {
		flex: 1;
		min-width: 0;
		padding: 6px 8px;
		overflow-wrap: anywhere;
		background: var(--soft);
		font-family: inherit;
	}
	.asked {
		margin-bottom: 14px;
	}
	b {
		display: block;
		margin-bottom: 6px;
	}
	p {
		margin: 6px 0 0;
	}
</style>
