<script lang="ts">
	import { ago } from 'engine/ago';
	import { can, type ListedRoom } from 'engine/rooms';
	import type { Account } from '../../worker/site';
	import { api, why } from '../accounts';
	import Icon from '../Icon.svelte';
	import { t, told } from '../text';
	import type { Words } from '../../worker/say';

	let {
		room,
		me,
		now,
		onchange
	}: { room: ListedRoom; me: Account; now: number; onchange: () => void } = $props();

	const at = $derived(`/api/rooms/${room.id}`);
	let open = $state<'' | 'menu' | 'rename' | 'delete'>('');
	let copied = $state(false);
	let error = $state<Words>('');

	const MINUTE = 60_000;
	const when = (time: number) =>
		now - time < MINUTE && time <= now
			? t('just now')
			: ago(time, now, document.documentElement.lang);
	const facts = $derived.by(() => {
		const whose = room.role !== 'owner' && room.by && t('{name}’s room', { name: room.by });
		if (room.gone) return [t('Deleted'), whose].filter(Boolean).join(' · ');
		const played = room.here.length
			? t('Here now: {names}', { names: room.here.join(', ') })
			: room.played
				? t('Played {when}', { when: when(room.played) })
				: t('Not played yet');
		const ends = room.ends && t('gone {when}', { when: when(room.ends) });
		return [played, whose, ends].filter(Boolean).join(' · ');
	});

	async function act(method: string, path: string, body?: object) {
		error = '';
		try {
			await api(path, method, body);
			open = '';
			onchange();
		} catch (e) {
			error = why(e);
		}
	}

	async function copy() {
		await navigator.clipboard.writeText(`${location.origin}/r/${room.id}`);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}

	function rename(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault();
		const name = String(new FormData(e.currentTarget).get('name'));
		void act('PATCH', at, { name });
	}
	const focus = (el: HTMLElement) => el.focus();
	const select = (el: HTMLInputElement) => el.select();
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = '')} />

<li>
	<div class="row">
		{#if room.gone}
			<span class="what">
				<s class="names">{room.name}</s>
				<span class="muted">{facts}</span>
			</span>
		{:else}
			<a class="what" href="/r/{room.id}">
				<b class="names">{room.name}</b>
				<span class="muted">{facts}</span>
			</a>
		{/if}
		<button
			class="quiet"
			class:open
			aria-expanded={!!open}
			aria-label={t('More for {name}', { name: room.name })}
			onclick={() => (open = open ? '' : 'menu')}
		>
			<Icon name="down" />
		</button>
	</div>
	{#if open === 'menu'}
		<div class="buttons">
			{#if !room.gone}
				<button class="btn" onclick={copy}>{copied ? t('Copied') : t('Copy invite link')}</button>
				{#if can(room.role, 'rename')}
					<button class="btn" onclick={() => (open = 'rename')}>{t('Rename')}</button>
				{/if}
				{#if can(room.role, 'delete') || me.admin}
					<button class="btn" onclick={() => (open = 'delete')}>{t('Delete')}</button>
				{/if}
			{/if}
			{#if room.gone || can(room.role, 'forget')}
				<button class="btn" onclick={() => act('DELETE', `${at}/me`)}>{t('Forget')}</button>
			{/if}
		</div>
	{:else if open === 'rename'}
		<form class="buttons" onsubmit={rename}>
			<input
				name="name"
				value={room.name}
				maxlength="80"
				aria-label={t('Room name')}
				autocomplete="off"
				{@attach select}
			/>
			<button class="btn main">{t('Save')}</button>
			<button class="btn" type="button" onclick={() => (open = '')}>{t('Cancel')}</button>
		</form>
	{:else if open === 'delete'}
		<p>{t('Delete {name} for everyone in it? Nothing brings it back.', { name: room.name })}</p>
		<div class="buttons">
			<button class="btn main" onclick={() => act('DELETE', at)}>{t('Delete')}</button>
			<button class="btn" onclick={() => (open = '')} {@attach focus}>{t('Keep')}</button>
		</div>
	{/if}
	{#if error}<p class="error" role="alert">{told(error)}</p>{/if}
</li>

<style>
	li {
		border-bottom: 1px solid var(--hair);
	}
	.row {
		display: flex;
		align-items: center;
	}
	.what {
		display: grid;
		flex: 1;
		gap: 2px;
		padding: 9px 6px;
		text-decoration: none;
	}
	a:hover {
		background: var(--ink);
		color: var(--paper);
	}
	a:hover span {
		color: inherit;
	}
	b,
	s {
		font-size: 18px;
	}
	.what > * {
		overflow-wrap: anywhere;
	}
	.quiet :global(svg) {
		width: 14px;
		height: 14px;
	}
	.open :global(svg) {
		transform: rotate(180deg);
	}
	.buttons,
	p {
		padding: 2px 6px 10px;
	}
	input {
		flex: 1 1 100%;
	}
</style>
