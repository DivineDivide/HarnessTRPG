<script module lang="ts">
	export const order = 85;
</script>

<script lang="ts">
	import CopyPicture from '../files/CopyPicture.svelte';
	import Pick from '../files/Pick.svelte';
	import { t } from '../text';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();
</script>

{#if thing.kind !== 'room' && thing.inside}
	<div class="buttons">
		<button class="btn" onclick={() => game.ask({ t: 'export', id: thing.id })}>
			{t('Export file')}
		</button>
		{#if thing.edit && thing.kind !== 'move'}
			<Pick disabled={game.taking.reading} pick={(files) => game.taking.take(files, thing.id)}>
				{game.taking.reading ? t('Reading…') : t('Add a file')}
			</Pick>
		{/if}
		{#if thing.kind !== 'scene'}<CopyPicture {game} {thing} />{/if}
	</div>
{/if}

<style>
	.buttons {
		margin-top: 20px;
	}
</style>
