<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Left, Part } from '../../worker/older';
	import type { Words } from '../../worker/say';
	import type { AnyFile } from '../../worker/system';
	import { why } from '../accounts';
	import { t, told } from '../text';
	import { becomes, thingsIn, type Bag } from './bag';
	import Becomes from './Becomes.svelte';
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
		more?: Left[];
		blocked?: boolean;
		take: (file: AnyFile) => Promise<void> | void;
		close: () => void;
		children?: Snippet;
	} = $props();

	let lost = $state<Left[]>([]);
	const lines = $derived(becomes(bag, [...lost, ...more]));
	let open = $state<Part>();
	let error = $state<Words>('');
	let busy = $state(false);
	const kept = new Map<string, string>();

	async function go() {
		busy = true;
		error = '';
		try {
			lost = await keep(bag.pictures, kept);
			// Seen first: whoever goes on then knows that they go without them.
			if (lost.length) open = 'picture';
			else await take(await settled(bag, kept));
		} catch (e) {
			error = why(e);
		} finally {
			busy = false;
		}
	}
</script>

<Modal title={bag.name} {close}>
	{#if lines.length}
		<Becomes {lines} bind:open />
	{:else}
		<p>{t('There is nothing in it.')}</p>
	{/if}
	{#if bag.card}<Card card={bag.card} thing={thingsIn(bag.file)[0]} />{/if}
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
	.error {
		color: var(--red);
	}
</style>
