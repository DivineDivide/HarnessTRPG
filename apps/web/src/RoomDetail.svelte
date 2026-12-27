<script lang="ts">
	import { DICE_RULES, type DiceRules } from '../worker/protocol';
	import type { Fixed } from '../worker/fields';
	import type { Person } from '../worker/table';
	import { api, why } from './accounts';
	import Part from './detail/Part.svelte';
	import Pick from './files/Pick.svelte';
	import type { Game } from './game.svelte';
	import { language, LANGUAGES } from './language.svelte';
	import LanguagePick from './LanguagePick.svelte';
	import Select from './Select.svelte';
	import { t } from './text';

	let { game }: { game: Game } = $props();

	const uid = $props.id();
	const view = $derived(game.conn.view!);
	const owns = $derived(view.me.id === view.owner);
	let copied = $state(false);
	/** Whom the owner is about to hand the room to. */
	let heir = $state('');

	async function copy() {
		await navigator.clipboard.writeText(location.origin + location.pathname);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}

	const ROLES = $derived([
		{ value: 'player', label: t('Player') },
		{ value: 'gm', label: t('GM') },
		{ value: 'owner', label: t('Owner') }
	]);
	function become(p: Fixed<Person>, role: string) {
		heir = role === 'owner' ? p.id : '';
		if (!heir) game.send({ t: 'gm', id: p.id, gm: role === 'gm' });
	}
	async function handOver() {
		try {
			await api(`/api/rooms/${game.id}`, 'PATCH', { owner: heir });
		} catch (e) {
			game.tell(why(e));
		}
		heir = '';
	}
	function named(p: Fixed<Person>, here: boolean): string {
		const { name } = p;
		const chosen = owns && p.id !== view.owner;
		const who =
			p.id === view.owner
				? t('{name} (owner)', { name })
				: p.gm && !chosen
					? t('{name} (GM)', { name })
					: name;
		return here ? who : t('{name}, away', { name: who });
	}
</script>

{#snippet face(p: Fixed<Person>, here: boolean)}
	<span
		class="face"
		class:away={!here}
		style:background={here ? game.together.tint(p.id) : null}
		style:color={here ? '#fff' : null}
	>
		{[...p.name][0]}
	</span>
{/snippet}
{#snippet faces()}
	{#each view.people.slice(0, 6) as p (p.id)}{@render face(
			p,
			game.conn.online.includes(p.id)
		)}{/each}
	{#if view.people.length > 6}{t('{n} more', { n: view.people.length - 6 })}{/if}
{/snippet}
{#snippet dice()}{t(DICE_RULES[view.dice])}{/snippet}
{#snippet speaks()}{LANGUAGES.find((x) => x.id === language.id)?.name}{/snippet}

<Part id="people" title={t('People')} glance={faces}>
	<ul>
		{#each view.people as p (p.id)}
			{@const here = game.conn.online.includes(p.id)}
			<li>
				{@render face(p, here)}
				<label class:muted={!here} for="{uid}-{p.id}">{named(p, here)}</label>
				{#if owns && p.id !== view.owner}
					<span class="role">
						<Select
							id="{uid}-{p.id}"
							value={p.gm ? 'gm' : 'player'}
							options={ROLES}
							onpick={(role) => become(p, role)}
						/>
					</span>
				{/if}
			</li>
			{#if heir === p.id}
				<li class="ask">
					<p>
						{t('Hand the room to {name}? You stay a GM, and only they can give it back.', {
							name: p.name
						})}
					</p>
					<button class="btn main" onclick={handOver}>{t('Hand it over')}</button>
					<button class="btn" onclick={() => (heir = '')}>{t('Keep it')}</button>
				</li>
			{/if}
		{/each}
	</ul>
	<div class="buttons">
		<button class="btn" onclick={copy}>{copied ? t('Copied') : t('Copy invite link')}</button>
		{#if view.discord}
			<a href={view.discord} target="_blank" rel="noreferrer">{t('Voice on Discord')} ↗</a>
		{/if}
	</div>
</Part>
<Part id="table" title={t('This table')} glance={dice}>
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
			<button class="btn main" onclick={() => game.ask({ t: 'save' })}>
				{t('Save as system')}
			</button>
		</div>
		<p class="muted">
			{t('A system keeps every thing as it stands now. People and the log stay here.')}
		</p>
	{/if}
</Part>
<Part id="files" title={t('Files')}>
	<div class="buttons">
		<Pick disabled={game.taking.reading} pick={(files) => game.taking.take(files)}>
			{game.taking.reading ? t('Reading…') : t('Add a file')}
		</Pick>
		<button class="btn" onclick={() => game.ask({ t: 'export' })}>{t('Export file')}</button>
	</div>
</Part>
<Part id="you" title={t('For you')} glance={speaks}>
	<LanguagePick />
</Part>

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
	li label {
		flex: 1;
		overflow-wrap: anywhere;
	}
	.role {
		flex: 0 0 96px;
	}
	.ask {
		flex-wrap: wrap;
	}
	.ask p {
		flex: 1 1 100%;
	}
	.save {
		margin: 12px 0 6px;
	}
</style>
