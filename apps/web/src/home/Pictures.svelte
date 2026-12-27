<script lang="ts">
	// The pictures someone has sent, to make room for others. Without any, nothing speaks of them.
	import { tick } from 'svelte';
	import type { Words } from '../../worker/say';
	import type { Pictures } from '../../worker/site';
	import { api, why } from '../accounts';
	import Part from '../detail/Part.svelte';
	import Icon from '../Icon.svelte';
	import { t, told } from '../text';

	/** The share of what each may keep from which it is nearly full. */
	const NEARLY = 0.9;

	const uid = $props.id();
	let kept = $state.raw<Pictures | null>(null);
	let error = $state<Words>('');
	/** The name of the one that goes if they say so. */
	let asking = $state('');
	let refused = $state<Words>('');
	let busy = false;
	let list = $state<HTMLElement>();

	const nearly = $derived(!!kept && kept.bytes > kept.most * NEARLY);

	/** Both are rounded up, so that nothing weighs nothing. */
	const mb = (bytes: number) => Math.ceil(bytes / 100_000) / 10;
	const kb = (bytes: number) => Math.ceil(bytes / 1000);
	const size = (bytes: number) =>
		kb(bytes) < 1000 ? t('{n} KB', { n: kb(bytes) }) : t('{n} MB', { n: mb(bytes) });

	async function load() {
		try {
			kept = await api<Pictures>('/api/pictures');
			error = '';
		} catch (e) {
			error = why(e);
		}
	}
	void load();

	function ask(name: string) {
		asking = asking === name ? '' : name;
		refused = '';
	}

	/** Puts the question away. The keyboard goes back to that place, where the next may be by now. */
	async function answered(name: string, place: number) {
		if (asking !== name) return;
		asking = '';
		await tick();
		const bins = list?.querySelectorAll<HTMLElement>('.foot button');
		bins?.[Math.min(place, bins.length - 1)]?.focus();
	}

	async function remove({ name, address }: Pictures['pictures'][number], place: number) {
		if (busy) return;
		busy = true;
		refused = '';
		try {
			await api(address, 'DELETE');
			// This browser keeps a picture for a year and would still show it in rooms. Asked anew, it won't.
			void fetch(address, { cache: 'reload' }).catch(() => {});
			await load();
			await answered(name, place);
		} catch (e) {
			refused = why(e);
		} finally {
			busy = false;
		}
	}

	function escape(e: KeyboardEvent) {
		if (e.key === 'Escape' && asking && kept)
			void answered(
				asking,
				kept.pictures.findIndex((p) => p.name === asking)
			);
	}
	const focus = (el: HTMLElement) => el.focus();
</script>

<svelte:window onkeydown={escape} />
<svelte:document onvisibilitychange={() => document.hidden || load()} />

{#snippet used()}
	{#if kept}
		{@const slots = { used: mb(kept.bytes), most: mb(kept.most) }}
		<span class="used" class:nearly>
			{nearly ? t('{used} of {most} MB, nearly full', slots) : t('{used} of {most} MB', slots)}
		</span>
	{/if}
{/snippet}

{#if kept?.pictures.length}
	<Part id="pictures" title={t('Your pictures')} glance={used}>
		{@render used()}
		<ul bind:this={list}>
			{#each kept.pictures as picture, i (picture.name)}
				{@const asked = asking === picture.name}
				{@const does = t('Remove picture {n}', { n: i + 1 })}
				<li>
					<img
						class:asked
						src={picture.address}
						alt={t('Picture {n}', { n: i + 1 })}
						loading="lazy"
						draggable="false"
					/>
					<div class="foot">
						<span class="muted">{size(picture.bytes)}</span>
						<button
							class="quiet"
							aria-expanded={asked}
							aria-label={does}
							data-tip={does}
							onclick={() => ask(picture.name)}
						>
							<Icon name="bin" />
						</button>
					</div>
					{#if asked}
						<div class="ask" role="group" aria-labelledby="{uid}-ask">
							<p id="{uid}-ask">
								{t('Remove this picture? Rooms that show it will show none from then on.')}
							</p>
							<div class="buttons">
								<button class="btn main" onclick={() => remove(picture, i)}>{t('Remove')}</button>
								<button class="btn" onclick={() => answered(picture.name, i)} {@attach focus}>
									{t('Keep')}
								</button>
							</div>
							{#if refused}<p class="error" role="alert">{told(refused)}</p>{/if}
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	</Part>
{/if}
{#if error}<p class="error" role="alert">{told(error)}</p>{/if}

<style>
	/* Beside a title in typewriter letters, the words need a second line. */
	.used {
		color: var(--muted);
		white-space: normal;
	}
	.nearly {
		color: var(--ink);
		font-weight: 600;
	}
	/* Each as wide as a size beside its button, whatever the look and the finger. */
	ul {
		position: relative;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--hit) + 54px), 1fr));
		gap: 8px;
		margin-top: 8px;
	}
	img {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		border: 1px solid var(--hair);
		background: var(--soft);
		object-fit: cover;
	}
	.asked {
		outline: 2px solid var(--red);
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		white-space: nowrap;
	}
	.foot :global(svg) {
		width: 15px;
		height: 15px;
	}
	/* Over the pictures below and the picker of looks, whose swatches are lifted too. */
	.ask {
		position: absolute;
		z-index: 2;
		right: 0;
		left: 0;
		padding: 10px 12px 12px;
		border: var(--edge);
		background: var(--paper);
		box-shadow: var(--front-shadow);
	}
	.ask .buttons {
		margin-top: 8px;
	}
	/* Brought into view with the frame around it, not flush with the screen. */
	.ask .btn {
		scroll-margin: 14px;
	}
	.error {
		margin-top: 8px;
	}
</style>
