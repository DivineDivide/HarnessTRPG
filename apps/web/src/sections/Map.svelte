<script module lang="ts">
	export const order = 30;
</script>

<script lang="ts">
	import { shortcut } from '../shortcuts.svelte';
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
	const marks = $derived(scene?.kind === 'scene' && !off);
	const does = $derived(thing.marked ? t('Take the mark off') : t('Mark it'));
	const mark = () => game.send({ t: 'mark', id: thing.id, on: !thing.marked });
	$effect(() => (marks ? shortcut({ keys: 'm', does, run: mark, once: true }) : undefined));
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
{#if scene?.kind === 'scene' && (marks || thing.take)}
	<div class="buttons">
		{#if marks}
			<button class="btn" onclick={mark}>{does}</button>
		{/if}
		{#if thing.take}
			<button
				class="btn"
				onclick={() => game.send({ t: off ? 'move' : 'offMap', id: thing.id, to: scene.id })}
			>
				{off ? t('Put it on the map') : t('Take it off the map')}
			</button>
		{/if}
	</div>
{/if}

<style>
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 8px;
	}
</style>
