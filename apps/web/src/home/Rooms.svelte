<script lang="ts">
	import { account, myRooms } from '../accounts';
	import { t } from '../text';
	import { when } from './when';

	let { me }: { me: string } = $props();
	const rooms = myRooms();
</script>

<h2>{t('Your rooms')}</h2>
{#if rooms.length}
	<ul>
		{#each rooms as r (r.id)}
			<li>
				<a href="/r/{r.id}" onclick={() => account.set(me)}>
					<b class="names">{r.system || t('Room')}</b>
					<span class="muted">{when(r.made)}</span>
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<p class="muted">{t('None in this browser yet.')}</p>
{/if}

<style>
	h2 {
		margin-top: 36px;
		padding-bottom: 6px;
		border-bottom: 2px solid var(--rule);
		font-size: 24px;
	}
	p {
		margin-top: 8px;
		font-size: 17px;
	}
	a {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 9px 6px;
		border-bottom: 1px solid var(--hair);
		text-decoration: none;
	}
	a:hover {
		background: var(--ink);
		color: var(--paper);
	}
	a:hover span {
		color: inherit;
	}
	b {
		flex: 1;
		font-size: 18px;
		overflow-wrap: anywhere;
	}
	span {
		flex: none;
	}
	@media (max-width: 760px) {
		h2 {
			margin-top: 24px;
		}
	}
</style>
