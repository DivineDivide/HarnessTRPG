<script module lang="ts">
	export const order = 60;
</script>

<script lang="ts">
	import type { Kind } from '../../worker/tree';
	import Holds from '../Holds.svelte';
	import Icon from '../Icon.svelte';
	import { KIND_LABEL } from '../icons';
	import { t } from '../text';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	const kinds = (Object.keys(KIND_LABEL) as Kind[]).filter((k) => k !== 'room');
</script>

{#if thing.inside && (thing.edit || game.holds(thing.id).length)}
	<h3>{t('Holds')}</h3>
	<Holds {game} {thing} />
	{#if thing.edit}
		<div class="add" role="group" aria-label={t('Add to {thing}', { thing: thing.name })}>
			{#each kinds as kind (kind)}
				<button
					aria-label={t('Add {kind}', { kind: t(KIND_LABEL[kind]).toLowerCase() })}
					onclick={() => game.send({ t: 'add', parent: thing.id, kind })}
				>
					<Icon name="plus" />{t(KIND_LABEL[kind])}
				</button>
			{/each}
		</div>
	{/if}
{/if}

<style>
	.add {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 1px;
		margin-top: 10px;
		border: 1px solid var(--hair);
		background: var(--hair);
	}
	.add button {
		display: flex;
		align-items: center;
		gap: 5px;
		min-height: var(--hit);
		padding: 0 8px;
		background: var(--paper);
	}
	@media (hover: hover) {
		.add button:hover {
			background: var(--ink);
			color: var(--paper);
		}
	}
	.add :global(svg) {
		width: 10px;
		height: 10px;
		stroke-width: 2.5;
	}
</style>
