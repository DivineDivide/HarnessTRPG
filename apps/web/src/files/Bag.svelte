<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Words } from '../../worker/say';
	import type { AnyFile } from '../../worker/system';
	import { why } from '../accounts';
	import { t, told } from '../text';
	import { becomes, thingsIn, type Bag } from './bag';
	import Card from './Card.svelte';
	import Modal from './Modal.svelte';
	import { keep, settled } from './taking.svelte';

	/** What a file becomes, seen before it is taken. */
	let {
		bag,
		act,
		more = [],
		blocked = false,
		take,
		close,
		children
	}: {
		bag: Bag;
		/** What taking it is called. */
		act: string;
		/** What stays behind here, beside what the file can't bring anywhere. */
		more?: Words[];
		blocked?: boolean;
		take: (file: AnyFile) => Promise<void> | void;
		close: () => void;
		children?: Snippet;
	} = $props();

	const parts = $derived(becomes(bag));
	const names = $derived(thingsIn(bag.file).map((x) => x.name));
	let lost = $state<string[]>([]);
	let error = $state<Words>('');
	let busy = $state(false);
	const left = $derived([...lost, ...more.map(told), ...bag.left.map(told)]);
	const kept = new Map<string, string>();

	async function go() {
		busy = true;
		error = '';
		try {
			lost = await keep(bag.pictures, kept);
			// Seen first: whoever goes on then knows that they go without them.
			if (!lost.length) await take(await settled(bag, kept));
		} catch (e) {
			error = why(e);
		} finally {
			busy = false;
		}
	}
</script>

<Modal title={bag.name} {close}>
	{#if parts.length}
		<p class="parts">{parts.join(', ')}</p>
		{#if names.join() !== bag.name}<p class="names">{names.join(', ')}</p>{/if}
	{:else}
		<p>{t('There is nothing in it.')}</p>
	{/if}
	{#if bag.card}<Card card={bag.card} thing={thingsIn(bag.file)[0]} />{/if}
	{#if left.length}
		<h3>{t('What stays behind')}</h3>
		<ul>
			{#each left as line, i (i)}<li>{line}</li>{/each}
		</ul>
	{/if}
	{@render children?.()}
	{#snippet foot()}
		<button class="btn main" disabled={busy || blocked} onclick={go}>
			{busy ? t('Sending…') : act}
		</button>
		<button class="btn" onclick={close}>{t('Cancel')}</button>
		{#if error}<p class="error" role="alert">{told(error)}</p>{/if}
	{/snippet}
</Modal>

<style>
	.parts {
		font-size: 18px;
		font-weight: 700;
	}
	.names {
		margin-top: 2px;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	h3 {
		margin-top: 16px;
	}
	ul {
		padding-left: 18px;
		list-style: disc;
	}
	li {
		margin-bottom: 4px;
		overflow-wrap: anywhere;
	}
	.error {
		color: var(--red);
	}
</style>
