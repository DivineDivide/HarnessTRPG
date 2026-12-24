<script lang="ts">
	import type { Site } from '../worker/site';
	import { ACCOUNTS, account, api, label, why } from './accounts';
	import SignIn from './home/SignIn.svelte';
	import Room from './Room.svelte';
	import { t, told } from './text';
	import type { Words } from '../worker/say';

	let { id }: { id: string } = $props();

	// ?as=bob opens the room as Bob in this tab, handy for a second tab.
	const as = new URLSearchParams(location.search).get('as');
	if (as && ACCOUNTS.includes(as)) account.set(as);
	const unknown = ACCOUNTS.length > 0 && account.get() === null;
	let picking = $state(unknown);
	let site = $state<Site | null>(null);
	let error = $state<Words>('');

	async function ask() {
		error = '';
		try {
			site = await api<Site>('/api/me');
		} catch (e) {
			error = why(e);
		}
	}
	if (!unknown) void ask();

	function pick(a: string) {
		account.set(a);
		picking = false;
		void ask();
	}
	/** To another test account, or on the built site to signing in. */
	function out() {
		if (ACCOUNTS.length) picking = true;
		site &&= { ...site, me: null };
	}
</script>

{#if site?.me && !picking}
	{#key site.me.id}
		<Room {id} person={site.me.id} onswitch={out} />
	{/key}
{:else if picking || site || error}
	<main class="desk">
		<div class="card">
			{#if picking}
				<h1>{t('Who are you?')}</h1>
				<p class="muted">{t('Pick a test account for this tab.')}</p>
				{#each ACCOUNTS as a (a)}
					<button class="who" onclick={() => pick(a)}>
						<span class="face">{label(a)[0]}</span>{label(a)}
					</button>
				{/each}
			{:else if site}
				<SignIn {site} joining />
			{:else}
				<h1>{told(error)}</h1>
				<button class="btn" onclick={ask}>{t('Try again')}</button>
			{/if}
			<a href="/">{t('Back to the lobby')}</a>
		</div>
	</main>
{/if}

<style>
	main {
		display: grid;
		place-items: center;
		min-height: 100dvh;
		padding: 16px;
	}
	.card {
		width: min(340px, 100%);
		padding: 28px 28px 24px;
		border: var(--edge);
		background: var(--paper);
	}
	h1 {
		font-size: 30px;
	}
	h1 + .btn {
		display: flex;
		margin-top: 16px;
	}
	p {
		margin: 4px 0 16px;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 44px;
		padding: 0 6px;
		border-top: 1px solid var(--hair);
		font-size: 18px;
	}
	.who:hover {
		background: var(--soft);
	}
	a {
		display: inline-block;
		margin-top: 18px;
	}
</style>
