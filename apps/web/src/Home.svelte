<script lang="ts">
	import { ACCOUNTS, account } from './accounts';
	import Account from './home/Account.svelte';
	import Look from './home/Look.svelte';
	import Rooms from './home/Rooms.svelte';
	import Shelf from './home/Shelf.svelte';
	import { t } from './text';

	let me = $state(account.get() ?? ACCOUNTS[0]);
</script>

<svelte:head><title>HarnessTRPG</title></svelte:head>

<div class="lobby">
	<header>
		<h1>Harness<br />TRPG</h1>
		<p>{t('A table for roleplaying games. Your group brings the rules.')}</p>
		<Account bind:me />
		<Rooms {me} />
		<Look />
	</header>
	<Shelf {me} />
</div>

<style>
	.lobby {
		display: grid;
		grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
		min-height: 100dvh;
	}
	header {
		padding: 40px 32px;
		border-right: 1px solid var(--ink);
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
	@media (max-width: 760px) {
		.lobby {
			grid-template-columns: minmax(0, 1fr);
		}
		header {
			padding: 24px 16px;
			border: 0;
			border-bottom: 1px solid var(--ink);
		}
		h1 {
			font-size: 46px;
		}
	}
</style>
