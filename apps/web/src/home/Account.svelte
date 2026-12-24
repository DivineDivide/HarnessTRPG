<script lang="ts">
	// Who this visitor is. On the built site it is a name to change; under `vite dev`, a test account.
	import type { Account } from '../../worker/site';
	import { ACCOUNTS, account, api, label, why } from '../accounts';
	import Select from '../Select.svelte';
	import { t, told } from '../text';
	import type { Words } from '../../worker/say';

	let { me, onchange }: { me: Account | null | undefined; onchange: () => void } = $props();

	const SIGNED_OUT = $derived({ value: '', label: t('Signed out') });
	let error = $state<Words>('');

	async function rename(e: Event & { currentTarget: HTMLInputElement }) {
		const input = e.currentTarget;
		error = '';
		try {
			input.value = (await api<{ name: string }>('/api/me', 'PATCH', { name: input.value })).name;
		} catch (e) {
			input.value = me!.name;
			error = why(e);
		}
	}

	async function signOut() {
		try {
			await api('/api/sign-out', 'POST');
			location.reload();
		} catch (e) {
			error = why(e);
		}
	}
</script>

<div class="line">
	<label for="me">{t('You are')}</label>
	{#if ACCOUNTS.length}
		<Select
			id="me"
			value={ACCOUNTS.find((a) => a === me?.id) ?? ''}
			options={[...ACCOUNTS.map((a) => ({ value: a, label: label(a) })), SIGNED_OUT]}
			onpick={(a) => {
				account.set(a);
				onchange();
			}}
		/>
	{:else}
		<input
			id="me"
			value={me!.name}
			maxlength="40"
			autocomplete="off"
			data-tip={t('The name others see in your rooms')}
			onchange={rename}
			onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
		/>
		<button class="btn" onclick={signOut}>{t('Sign out')}</button>
	{/if}
</div>
{#if error}<p class="error" role="alert">{told(error)}</p>{/if}

<style>
	.line {
		margin-top: 24px;
	}
	label {
		width: 56px;
	}
</style>
