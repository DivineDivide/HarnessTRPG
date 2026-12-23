<script module lang="ts">
	export const order = 90;
</script>

<script lang="ts">
	import { t } from '../text';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	const holder = $derived(thing.parent ? game.things.get(thing.parent) : undefined);
	const holds = $derived(game.holds(thing.id).length);
	let removing = $state(false);
</script>

<div class="buttons">
	{#if !game.desk.win(thing.id)}
		<button class="btn" onclick={() => game.open(thing.id)}>{t('Open window')}</button>
	{/if}
	{#if thing.kind !== 'room'}
		{#if game.me.gm}
			<button class="btn" onclick={() => game.ask({ t: 'show', id: thing.id })}>
				{t('Show to everyone')}
			</button>
		{/if}
		{#if thing.edit}
			{#if holder?.edit}
				<button class="btn" onclick={() => game.send({ t: 'copy', id: thing.id })}>
					{t('Copy')}
				</button>
			{/if}
			{#if removing}
				<button
					class="btn main"
					onclick={() => {
						removing = false;
						game.send({ t: 'remove', id: thing.id });
					}}
				>
					{holds
						? t('Remove {thing} and all it holds', { thing: thing.name })
						: t('Remove {thing}', { thing: thing.name })}
				</button>
				<button class="btn" onclick={() => (removing = false)}>{t('Keep it')}</button>
			{:else}
				<button class="btn" onclick={() => (removing = true)}>{t('Remove…')}</button>
			{/if}
		{/if}
	{/if}
</div>

<style>
	.buttons {
		margin-top: 20px;
	}
</style>
