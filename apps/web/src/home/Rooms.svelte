<script lang="ts">
	import { ordered, type By, type ListedRoom } from 'engine/rooms';
	import type { Account } from '../../worker/site';
	import { api, why } from '../accounts';
	import Select from '../Select.svelte';
	import { t, told } from '../text';
	import RoomRow from './RoomRow.svelte';
	import type { Words } from '../../worker/say';

	let { me }: { me: Account } = $props();

	/** Who is in a room now is asked again while someone looks. */
	const AGAIN_MS = 60_000;
	/** So few rooms need no search. */
	const FEW = 3;

	let rooms = $state.raw<ListedRoom[] | null>(null);
	let now = $state(Date.now());
	let error = $state<Words>('');
	let query = $state('');
	let by = $state<By>('played');
	let show = $state<'all' | 'mine' | 'shared' | 'everyone'>('all');
	const everyone = $derived(show === 'everyone');

	const shown = $derived.by(() => {
		const q = query.trim().toLocaleLowerCase();
		const mine = (r: ListedRoom) => r.role === 'owner';
		const list = (rooms ?? []).filter(
			(r) =>
				r.name.toLocaleLowerCase().includes(q) &&
				(show === 'mine' ? mine(r) : show === 'shared' ? !mine(r) : true)
		);
		return ordered(list, by, document.documentElement.lang);
	});

	async function load(all = everyone) {
		try {
			const list = await api<ListedRoom[]>(`/api/rooms${all ? '?all' : ''}`);
			// An answer to what was asked before the last press is no answer.
			if (all !== everyone) return;
			rooms = list;
			now = Date.now();
			error = '';
		} catch (e) {
			error = why(e);
		}
	}
	const look = () => document.hidden || load();
	$effect(() => {
		void load(everyone);
		const again = setInterval(look, AGAIN_MS);
		return () => clearInterval(again);
	});
</script>

<svelte:document onvisibilitychange={look} />

<h2>{t('Your rooms')}</h2>
{#if me.admin || (rooms?.length ?? 0) > FEW}
	<div class="tools">
		<input
			placeholder={t('Search rooms')}
			aria-label={t('Search rooms')}
			autocomplete="off"
			bind:value={query}
		/>
		<div class="line">
			<label for="rooms-by">{t('Sort by')}</label>
			<Select
				id="rooms-by"
				value={by}
				options={[
					{ value: 'played', label: t('Last played') },
					{ value: 'new', label: t('Newest') },
					{ value: 'name', label: t('Name') }
				]}
				onpick={(v) => (by = v as By)}
			/>
		</div>
		<div class="line">
			<label for="rooms-show">{t('Show')}</label>
			<Select
				id="rooms-show"
				value={show}
				options={[
					{ value: 'all', label: t('All') },
					{ value: 'mine', label: t('Mine') },
					{ value: 'shared', label: t('Shared with me') },
					...(me.admin ? [{ value: 'everyone', label: t('Everyone’s') }] : [])
				]}
				onpick={(v) => (show = v as typeof show)}
			/>
		</div>
	</div>
{/if}
{#if shown.length}
	<ul>
		{#each shown as room (room.id)}<RoomRow {room} {me} {now} onchange={() => load()} />{/each}
	</ul>
{:else if rooms}
	<p class="muted">{rooms.length ? t('No room matches.') : t('None yet.')}</p>
{/if}
{#if error}<p class="error" role="alert">{told(error)}</p>{/if}

<style>
	h2 {
		margin-top: 36px;
		padding-bottom: 6px;
		border-bottom: 2px solid var(--rule);
		font-size: 24px;
	}
	.tools {
		margin: 8px 0;
	}
	label {
		width: 56px;
	}
	p {
		margin-top: 8px;
		font-size: 17px;
	}
	@media (max-width: 760px) {
		h2 {
			margin-top: 24px;
		}
	}
</style>
