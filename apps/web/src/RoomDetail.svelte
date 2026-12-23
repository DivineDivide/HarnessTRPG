<script lang="ts">
	import { DICE_RULES, type DiceRules } from '../worker/protocol';
	import type { Game } from './game.svelte';
	import Select from './Select.svelte';
	import { t } from './text';

	let { game }: { game: Game } = $props();

	const uid = $props.id();
	const view = $derived(game.conn.view!);
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(location.origin + location.pathname);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}
</script>

<h3>{t('People')}</h3>
<ul>
	{#each view.people as p (p.id)}
		{@const here = game.conn.online.includes(p.id)}
		{@const who = p.gm ? t('{name} (GM)', { name: p.name }) : p.name}
		<li class:muted={!here}>
			<span
				class="face"
				class:away={!here}
				style:background={here ? game.together.tint(p.id) : null}
				style:color={here ? '#fff' : null}
			>
				{[...p.name][0]}
			</span>
			<span>{here ? who : t('{name}, away', { name: who })}</span>
		</li>
	{/each}
</ul>
<div class="buttons">
	<button class="btn" onclick={copy}>{copied ? t('Copied') : t('Copy invite link')}</button>
	{#if view.discord}
		<a href={view.discord} target="_blank" rel="noreferrer">{t('Voice on Discord')} ↗</a>
	{/if}
</div>

<h3>{t('Table')}</h3>
<div class="line">
	{#if view.me.gm}
		<label for="{uid}-dice">{t('Dice')}</label>
		<Select
			id="{uid}-dice"
			value={view.dice}
			options={Object.entries(DICE_RULES).map(([value, name]) => ({
				value,
				label: t(name)
			}))}
			onpick={(rules) => game.send({ t: 'dice', rules: rules as DiceRules })}
		/>
	{:else}
		<span class="label">{t('Dice')}</span>
		<span class="value">{t(DICE_RULES[view.dice])}</span>
	{/if}
</div>
{#if view.me.gm}
	<div class="line">
		<label for="{uid}-discord">{t('Discord')}</label>
		<input
			id="{uid}-discord"
			placeholder="https://discord.gg/…"
			autocomplete="off"
			value={view.discord}
			onchange={(e) => game.send({ t: 'discord', link: e.currentTarget.value })}
			onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
		/>
	</div>
	<div class="buttons save">
		<button class="btn main" onclick={() => game.ask({ t: 'save' })}>{t('Save as system')}</button>
		<button class="btn" onclick={() => game.ask({ t: 'export' })}>{t('Export file')}</button>
	</div>
	<p class="muted">
		{t('A system keeps every thing as it stands now. People and the log stay here.')}
	</p>
{/if}

<style>
	ul {
		display: grid;
		gap: 6px;
		margin-bottom: 12px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.save {
		margin: 12px 0 6px;
	}
</style>
