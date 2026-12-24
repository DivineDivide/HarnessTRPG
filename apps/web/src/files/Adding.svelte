<script lang="ts">
	import { say } from '../../worker/say';
	import type { AnyFile } from '../../worker/system';
	import type { Game } from '../game.svelte';
	import Select from '../Select.svelte';
	import { t } from '../text';
	import { firstPlace, leftHere, placesFor } from './adding';
	import Bag from './Bag.svelte';
	import { fits } from './taking.svelte';

	/** A file dropped or picked in an open room, from the drop to the message that adds it. */
	let { game }: { game: Game } = $props();

	const uid = $props.id();
	const { taking } = $derived(game);
	const view = $derived(game.conn.view!);
	const places = $derived(taking.bag ? placesFor(view, taking.to) : []);
	let picked = $state('');
	const to = $derived(
		places.some((p) => p.value === picked) ? picked : firstPlace(view, places, taking.to)
	);
	let over = $state(false);

	const holdsFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

	function dragover(e: DragEvent) {
		if (!holdsFiles(e)) return;
		e.preventDefault();
		// A picture field in sight refuses what is not dropped on it, and the room doesn't.
		e.dataTransfer!.dropEffect = 'copy';
		over = true;
	}

	function drop(e: DragEvent) {
		over = false;
		// A picture field has taken it.
		if (e.defaultPrevented || !holdsFiles(e)) return;
		e.preventDefault();
		void taking.take([...e.dataTransfer!.files]);
	}

	function add(file: AnyFile) {
		if (fits(file)) game.send({ t: 'addFile', to, file });
		else game.tell(say('That is too much to add to a room at once.'));
		picked = '';
		taking.putAway();
	}
</script>

<svelte:window
	ondragover={dragover}
	ondragleave={(e) => (over = over && !!e.relatedTarget)}
	ondrop={drop}
/>

{#if over}<p class="over">{t('Drop the file to add it to this room')}</p>{/if}

{#if taking.bag}
	{#key taking.bag}
		<Bag
			bag={taking.bag}
			act={t('Add')}
			more={leftHere(taking.bag, view)}
			blocked={!to}
			take={add}
			close={() => taking.putAway()}
		>
			{#if places.length}
				<div class="line to">
					<label for="{uid}-to">{t('Add it to')}</label>
					<Select id="{uid}-to" options={places} value={to} onpick={(id) => (picked = id)} />
				</div>
			{:else}
				<p class="to">{t('Nothing here is yours to add it to. Ask the GM for a character.')}</p>
			{/if}
		</Bag>
	{/key}
{/if}

<style>
	.over {
		position: fixed;
		z-index: 35;
		inset: auto 16px 24px;
		width: max-content;
		max-width: calc(100% - 32px);
		margin: 0 auto;
		padding: 10px 18px;
		border: 2px dashed var(--red);
		background: var(--red-soft);
		font: var(--names-style) 700 20px/1.2 var(--names);
		pointer-events: none;
	}
	.to {
		margin-top: 16px;
	}
</style>
