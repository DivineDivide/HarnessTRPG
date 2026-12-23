<script module lang="ts">
	export const order = 30;
</script>

<script lang="ts">
	import { t } from '../text';
	import WhoPick from '../WhoPick.svelte';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	const scene = $derived(thing.parent ? game.things.get(thing.parent) : undefined);
	const off = $derived(thing.x === undefined);
	const leads = $derived(
		thing.kind === 'scene' &&
			game.me.gm &&
			(!!thing.lead || game.holds(thing.id).some((x) => x.kind === 'scene'))
	);
</script>

{#if leads}
	<WhoPick
		{game}
		title={t('Led by')}
		who={thing.lead ?? []}
		nobody={t('GM only')}
		pick={(who) => game.send({ t: 'lead', id: thing.id, who })}
	/>
{/if}
{#if thing.take && scene?.kind === 'scene'}
	<div class="buttons">
		<button
			class="btn"
			onclick={() => game.send({ t: off ? 'move' : 'offMap', id: thing.id, to: scene.id })}
		>
			{off ? t('Put it on the map') : t('Take it off the map')}
		</button>
	</div>
{/if}

<style>
	.buttons {
		margin-top: 8px;
	}
</style>
