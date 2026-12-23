<script lang="ts">
	import { ACCOUNTS, account, label } from './accounts';
	import Room from './Room.svelte';
	import { t } from './text';

	let { id }: { id: string } = $props();

	// ?as=bob opens the room as Bob in this tab, handy for a second tab.
	const asked = new URLSearchParams(location.search).get('as');
	if (asked && ACCOUNTS.includes(asked)) account.set(asked);
	let me = $state(account.get());

	function pick(a: string) {
		account.set(a);
		me = a;
	}
</script>

{#if me}
	{#key me}
		<Room {id} person={me} onswitch={() => (me = null)} />
	{/key}
{:else}
	<main class="desk">
		<div>
			<h1>{t('Who are you?')}</h1>
			<p class="muted">{t('Pick a test account for this tab.')}</p>
			{#each ACCOUNTS as a (a)}
				<button onclick={() => pick(a)}><span class="face">{label(a)[0]}</span>{label(a)}</button>
			{/each}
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
	div {
		width: min(340px, 100%);
		padding: 28px 28px 24px;
		border: 1px solid var(--ink);
		background: var(--paper);
	}
	h1 {
		font-size: 30px;
	}
	p {
		margin: 4px 0 16px;
	}
	button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 44px;
		padding: 0 6px;
		border-top: 1px solid var(--hair);
		font-size: 18px;
	}
	button:hover {
		background: var(--soft);
	}
	a {
		display: inline-block;
		margin-top: 18px;
	}
</style>
