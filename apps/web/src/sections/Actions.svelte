<script module lang="ts">
	export const order = 5;
</script>

<script lang="ts">
	import Icon from '../Icon.svelte';
	import { t } from '../text';
	import type { SectionProps } from '.';

	/** What is done with a thing in play. The rest is under More. */
	let { game, thing }: SectionProps = $props();

	const shut = $derived(!game.desk.win(thing.id));
	const shows = $derived(thing.kind !== 'room' && game.me.gm);
</script>

{#if shut || shows}
	<div class="buttons">
		{#if shut}
			<button class="btn" onclick={() => game.open(thing.id)}>
				<Icon name="window" />{t('Open window')}
			</button>
		{/if}
		{#if shows}
			<button class="btn" onclick={() => game.ask({ t: 'show', id: thing.id })}>
				<Icon name="eye" />{t('Show to everyone')}
			</button>
		{/if}
	</div>
{/if}
