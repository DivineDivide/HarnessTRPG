<script lang="ts">
	import { DICE_RULES, type Listed } from '../../worker/protocol';
	import { api, why } from '../accounts';
	import { opensAtOnce, type Bag as Brought } from '../files/bag';
	import Bag from '../files/Bag.svelte';
	import FileKeys from '../files/FileKeys.svelte';
	import Pick from '../files/Pick.svelte';
	import { Taking } from '../files/taking.svelte';
	import Icon from '../Icon.svelte';
	import { t, told } from '../text';
	import { when } from './when';
	import type { Words } from '../../worker/say';

	let systems = $state<Listed[]>([]);
	let busy = $state('');
	let error = $state<Words>('');
	let over = $state(false);
	const taking = new Taking((words) => (error = words));

	api<Listed[]>('/api/systems').then(
		(list) => (systems = list),
		(e) => (error = why(e))
	);

	async function make(from: { system: string } | { file: string }) {
		if (busy) return;
		busy = 'system' in from ? from.system : 'file';
		error = '';
		try {
			const { id } = await api<{ id: string }>('/api/rooms', 'POST', from);
			location.href = `/r/${id}`;
		} catch (e) {
			error = why(e);
		} finally {
			busy = '';
		}
	}

	/** A room that is whole opens at once. What brings pictures or leaves some behind is seen first. */
	async function open(files: File[]) {
		if (!files.length || busy) return;
		error = '';
		const bag = await taking.read(files);
		if (!bag) return;
		// One thing makes no room, which the site says before any picture is sent.
		if (opensAtOnce(bag) || 'thing' in bag.file) await make({ file: JSON.stringify(bag.file) });
		else taking.bag = bag;
	}

	async function start(file: Brought['file']) {
		const { id } = await api<{ id: string }>('/api/rooms', 'POST', { file: JSON.stringify(file) });
		location.href = `/r/${id}`;
	}
</script>

<svelte:window
	ondragover={(e) => {
		e.preventDefault();
		over = !!e.dataTransfer?.types.includes('Files');
	}}
	ondragleave={(e) => (over = !!e.relatedTarget)}
	ondrop={(e) => {
		e.preventDefault();
		over = false;
		void open([...(e.dataTransfer?.files ?? [])]);
	}}
/>

<main class="desk" class:over>
	<div class="top">
		<h2>{t('Start a room')}</h2>
		<p>{t('You will be its GM. Send its link to your players.')}</p>
		<Pick disabled={!!busy || taking.reading} pick={open}>
			<Icon name="file" />{taking.reading ? t('Reading…') : t('Open a file')}
		</Pick>
	</div>
	{#if error}<p class="notice" role="alert">{told(error)}</p>{/if}
	<div class="shelf">
		{#each systems as s (s.id)}
			<button
				class="book"
				class:saved={s.by}
				class:blank={!s.cover}
				disabled={!!busy}
				data-system={s.id}
				onclick={() => make({ system: s.id })}
			>
				<span class="title names">{s.name}</span>
				<span class="rules">{t(DICE_RULES[s.dice])}</span>
				<span class="art">
					{#if s.cover}<img src={s.cover} alt="" />{/if}
				</span>
				<span class="foot">
					<span>{s.by ? t('{name}, {when}', { name: s.by, when: when(s.at!) }) : ''}</span>
					<b>{busy === s.id ? t('Opening…') : t('Make a room')}</b>
				</span>
			</button>
		{/each}
	</div>
	<!-- Chaosium asks for these words wherever its games are named. -->
	<p class="owed">
		{t(
			'This website uses trademarks and/or copyrights owned by Chaosium Inc/Moon Design Publications LLC, which are used under Chaosium Inc’s Fan Material Policy. We are expressly prohibited from charging you to use or access this content. This website is not published, endorsed, or specifically approved by Chaosium Inc. For more information about Chaosium Inc’s products, please visit www.chaosium.com.'
		)}
	</p>
	{#if over}<p class="drop names">{t('Drop the file to open its table')}</p>{/if}
</main>

<FileKeys {taking} pick={open} busy={!!busy} />
{#if taking.bag}
	{#key taking.bag}
		<Bag
			bag={taking.bag}
			act={t('Open room')}
			more={taking.bag.loose?.map((x) => x.left)}
			take={start}
			close={() => taking.putAway()}
		/>
	{/key}
{/if}

<style>
	h2 {
		font-size: 24px;
	}
	main {
		position: relative;
		padding: 40px clamp(16px, 4vw, 56px) 64px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 8px 18px;
	}
	.top h2,
	.top p {
		background: var(--desk);
	}
	.top p {
		flex: 1 1 260px;
		margin: 0;
		font-size: 17px;
	}
	.top :global(.btn) {
		align-self: center;
	}
	.top :global(svg) {
		width: 15px;
		height: 15px;
	}
	.notice {
		margin-top: 20px;
		padding: 12px 16px;
		border: 1px solid var(--red);
		background: var(--paper);
		font-size: 17px;
	}
	.shelf {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
		gap: 32px 28px;
		max-width: 1100px;
		margin-top: 32px;
	}
	/* The site's own books are bound in black, and people's in white. */
	.book {
		--cover: var(--binding);
		--print: var(--on-binding);
		display: flex;
		flex-direction: column;
		aspect-ratio: 3 / 4;
		overflow: hidden;
		border: var(--edge);
		background: var(--cover);
		color: var(--print);
		box-shadow:
			inset 7px 0 0 -1px rgb(128 128 128 / 0.28),
			0 18px 26px -18px rgb(0 0 0 / 0.75);
		transition:
			transform 0.15s,
			box-shadow 0.15s;
	}
	.saved {
		--cover: var(--paper);
		--print: var(--ink);
	}
	.book:hover:not(:disabled),
	.book:focus-visible {
		box-shadow:
			inset 7px 0 0 -1px rgb(128 128 128 / 0.28),
			0 30px 34px -20px rgb(0 0 0 / 0.8);
		transform: translateY(-5px);
	}
	.title {
		display: -webkit-box;
		padding: 18px 16px 0 22px;
		overflow: hidden;
		font-size: 31px;
		line-height: 1.02;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow-wrap: anywhere;
	}
	.rules {
		padding: 8px 16px 14px 22px;
		opacity: 0.8;
	}
	.art {
		flex: 1;
		min-height: 0;
		margin-left: 6px;
		overflow: hidden;
	}
	.art img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* With no picture, squared paper waiting for a map. */
	.blank .art {
		background:
			linear-gradient(rgb(128 128 128 / 0.35) 1px, transparent 1px) 0 0 / 22px 22px,
			linear-gradient(90deg, rgb(128 128 128 / 0.35) 1px, transparent 1px) 0 0 / 22px 22px;
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 42px;
		padding: 0 14px 0 22px;
	}
	.foot span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.foot b {
		flex: none;
		text-decoration: underline 2px var(--red);
		text-underline-offset: 4px;
	}
	.book:hover:not(:disabled) .foot {
		background: var(--red);
		color: var(--on-red);
	}
	.book:hover:not(:disabled) .foot b {
		text-decoration-color: transparent;
	}
	.owed {
		max-width: 80ch;
		margin: 40px 0 0;
		background: var(--desk);
		color: var(--muted);
		font-size: 14px;
	}
	.drop {
		position: absolute;
		inset: 12px;
		display: grid;
		place-items: center;
		border: 3px dashed var(--red);
		background: var(--red-soft);
		font-size: 34px;
		text-align: center;
	}
	@media (max-width: 760px) {
		main {
			padding-top: 28px;
		}
		.shelf {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 18px 14px;
		}
		.title {
			padding: 14px 8px 0 16px;
			font-size: 23px;
		}
		.rules {
			padding: 6px 8px 10px 16px;
		}
		.foot {
			padding: 0 8px 0 16px;
		}
		.foot span:empty {
			display: none;
		}
		.saved .foot {
			flex-wrap: wrap;
			gap: 0 8px;
			padding-block: 6px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.book {
			transition: none;
		}
	}
</style>
