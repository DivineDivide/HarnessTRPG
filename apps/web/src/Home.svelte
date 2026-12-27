<script lang="ts">
	import type { Site } from '../worker/site';
	import { ACCOUNTS, account, api, why } from './accounts';
	import Account from './home/Account.svelte';
	import Look from './home/Look.svelte';
	import Pictures from './home/Pictures.svelte';
	import Rooms from './home/Rooms.svelte';
	import Shelf from './home/Shelf.svelte';
	import SignIn from './home/SignIn.svelte';
	import { t, told } from './text';
	import type { Words } from '../worker/say';

	let site = $state<Site | null>(null);
	let error = $state<Words>('');
	const me = $derived(site?.me);
	const member = $derived(!!me && !me.guest);

	async function ask() {
		try {
			site = await api<Site>('/api/me');
		} catch (e) {
			error = why(e);
		}
	}
	if (ACCOUNTS.length && account.get() === null) account.set(ACCOUNTS[0]);
	void ask();
</script>

<svelte:head><title>HarnessTRPG</title></svelte:head>

<div class="lobby">
	<header>
		<h1>Harness<br />TRPG</h1>
		<p>{t('A table for roleplaying games. Your group brings the rules.')}</p>
		{#if error}<p class="error" role="alert">{told(error)}</p>{/if}
		{#if site && (ACCOUNTS.length || member)}<Account {me} onchange={ask} />{/if}
		{#if site && !member}<div class="in"><SignIn {site} /></div>{/if}
		{#if me}{#key me.id}<Rooms {me} />{#if member}<Pictures />{/if}{/key}{/if}
		<Look />
	</header>
	<Shelf />
</div>

<style>
	.lobby {
		display: grid;
		grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
		min-height: 100dvh;
	}
	header {
		padding: 40px 32px;
		border-right: var(--edge);
	}
	h1 {
		margin-bottom: 14px;
		font-size: 58px;
		line-height: 0.92;
		letter-spacing: -0.02em;
	}
	header > p {
		font-size: 17px;
	}
	.in {
		margin-top: 28px;
	}
	@media (max-width: 760px) {
		.lobby {
			grid-template-columns: minmax(0, 1fr);
		}
		header {
			padding: 24px 16px;
			border: 0;
			border-bottom: var(--edge);
		}
		h1 {
			font-size: 46px;
		}
	}
</style>
