<script lang="ts">
	import { showable } from 'engine/address';
	import { plainName } from 'engine/markdown';
	import { valueOf } from '../../../worker/fields';
	import { TableError } from '../../../worker/limits';
	import Icon from '../../Icon.svelte';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import { Soon } from '../soon.svelte';
	import { Typed } from '../typed.svelte';
	import TypedInput from '../TypedInput.svelte';
	import { ICONS } from './icons';
	import PickIcon from './PickIcon.svelte';
	import { upload } from './upload';

	let { game, thing, field, id }: ValueProps = $props();
	const name = $derived(plainName(field.label));
	const address = new Soon(
		() => game,
		() => valueOf(field) as string
	);
	const kept = $derived(address.value.startsWith('/api/pictures/'));
	const icon = $derived(ICONS.find((x) => x.address === address.value));
	const stands = $derived(icon ? t(icon.name) : kept ? t('Kept here') : 'https://…');
	const typed = new Typed(
		() => ({ game, thing, field }),
		// The address of a picture kept here, or of an icon, says nothing to a person.
		() => (kept || icon ? '' : address.value),
		(text) => {
			address.show(text);
			return text;
		}
	);
	let picker = $state<HTMLInputElement>();
	let over = $state(false);
	let busy = $state(false);

	function set(to: string) {
		typed.send(to);
		address.show(to);
	}

	async function take(file: File | undefined) {
		if (!file || busy) return;
		busy = true;
		try {
			set(await upload(file));
		} catch (e) {
			if (!(e instanceof TableError)) throw e;
			game.tell(e.said);
		} finally {
			busy = false;
		}
	}

	function paste(e: ClipboardEvent) {
		const file = e.clipboardData?.files[0];
		if (!file) return;
		e.preventDefault();
		void take(file);
	}

	function drop(e: DragEvent) {
		e.preventDefault();
		over = false;
		void take(e.dataTransfer?.files[0]);
	}
</script>

<!-- A file dropped beside the box would otherwise take the whole page's place. -->
<svelte:window
	ondragover={(e) => {
		if (!thing.edit || e.defaultPrevented) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
	}}
/>

{#if thing.edit}
	<div
		class="value"
		class:over
		role="group"
		aria-label={name}
		tabindex="-1"
		ondragover={(e) => {
			e.preventDefault();
			over = true;
		}}
		ondragleave={(e) => (over = e.currentTarget.contains(e.relatedTarget as Node | null))}
		ondrop={drop}
		onpaste={paste}
		data-pastes
	>
		{#if showable(address.value)}
			<img src={address.value} alt={name} referrerpolicy="no-referrer" />
		{/if}
		<div class="from">
			<TypedInput
				{typed}
				{id}
				placeholder={busy ? t('Sending…') : stands}
				tip={t('Paste or drop a picture, or type its web address.')}
			/>
			<PickIcon field={name} value={address.value} disabled={busy} onpick={set} />
			<button
				type="button"
				class="quiet"
				disabled={busy}
				aria-label={t('Pick a picture for {field}', { field: name })}
				data-tip={t('Pick a picture')}
				onclick={() => picker?.click()}
			>
				<Icon name="file" />
			</button>
			{#if address.value}
				<button
					type="button"
					class="quiet"
					aria-label={t('Take away the picture of {field}', { field: name })}
					data-tip={t('Take the picture away')}
					onclick={() => set('')}
				>
					<Icon name="close" />
				</button>
			{/if}
			<input
				bind:this={picker}
				type="file"
				accept="image/*"
				hidden
				onchange={(e) => {
					void take(e.currentTarget.files?.[0]);
					e.currentTarget.value = '';
				}}
			/>
		</div>
		{#if address.value && !showable(address.value)}
			<p class="muted">{t('A picture shows only from an address that starts with https://.')}</p>
		{/if}
	</div>
{:else if showable(address.value)}
	<div class="value"><img {id} src={address.value} alt={name} referrerpolicy="no-referrer" /></div>
{/if}

<style>
	.value {
		flex: 4 1 0;
	}
	.value:focus {
		outline: none;
	}
	.over {
		outline: 2px solid var(--red);
		outline-offset: 2px;
	}
	.from {
		display: flex;
		align-items: center;
	}
	img {
		display: block;
		max-width: 100%;
		max-height: 180px;
		margin: 3px 0;
		border: var(--edge);
	}
	.from :global(svg) {
		width: 14px;
		height: 14px;
	}
	p {
		padding: 0 6px;
	}
</style>
