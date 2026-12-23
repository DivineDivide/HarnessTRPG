<script lang="ts">
	import { DICE_RULES, type DiceRules } from '../worker/protocol';
	import { label } from './accounts';
	import type { Game } from './game.svelte';
	import Select from './Select.svelte';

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

<h3>People</h3>
<ul>
	{#each view.people as p (p.id)}
		<li class:muted={!p.online}>
			<span class="face" class:away={!p.online}>{label(p.id)[0]}</span>
			<span>{label(p.id)}{p.id === view.gm ? ' (GM)' : ''}{p.online ? '' : ', away'}</span>
		</li>
	{/each}
</ul>
<div class="buttons">
	<button class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy invite link'}</button>
	{#if view.discord}
		<a href={view.discord} target="_blank" rel="noreferrer">Voice on Discord ↗</a>
	{/if}
</div>

<h3>Table</h3>
<div class="line">
	{#if view.me.gm}
		<label for="{uid}-dice">Dice</label>
		<Select
			id="{uid}-dice"
			value={view.dice}
			options={Object.entries(DICE_RULES).map(([value, label]) => ({ value, label }))}
			onpick={(rules) => game.send({ t: 'dice', rules: rules as DiceRules })}
		/>
	{:else}
		<span class="label">Dice</span><span class="value">{DICE_RULES[view.dice]}</span>
	{/if}
</div>
{#if view.me.gm}
	<div class="line">
		<label for="{uid}-discord">Discord</label>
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
		<button class="btn main" onclick={() => game.send({ t: 'save' })}>Save as system</button>
		<button class="btn" onclick={() => game.send({ t: 'export' })}>Export file</button>
	</div>
	<p class="muted">A system keeps every thing as it stands now. People and the log stay here.</p>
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
