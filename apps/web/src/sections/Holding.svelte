<script module lang="ts">
	export const order = 60;
</script>

<script lang="ts">
	import type { Kind } from '../../worker/tree';
	import Part from '../detail/Part.svelte';
	import Holds from '../Holds.svelte';
	import Icon from '../Icon.svelte';
	import { KIND_LABEL } from '../icons';
	import Preview from '../sheet/Preview.svelte';
	import { t } from '../text';
	import type { SectionProps } from '.';
	import { NEW_THING } from '../../worker/protocol';

	let { game, thing }: SectionProps = $props();

	const kinds = (Object.keys(KIND_LABEL) as Kind[]).filter((k) => k !== 'room');
	const held = $derived(game.holds(thing.id));
	const templates = $derived(game.conn.view?.templates ?? []);
	/** A character starts from one of the templates, once there are any. */
	let choosing = $state(false);

	function add(kind: Kind) {
		if (kind === 'character' && templates.length && !choosing) return (choosing = true);
		choosing = false;
		game.send({ t: 'add', parent: thing.id, kind, called: t(NEW_THING[kind]) });
	}
</script>

{#snippet counts()}
	{#each kinds as kind (kind)}
		{@const n = held.filter((x) => x.kind === kind).length}
		{#if n}<span class="count"><Icon name={kind} />{n}</span>{/if}
	{/each}
{/snippet}

{#snippet form()}
	<div class="add" role="group" aria-label={t('Add to {thing}', { thing: thing.name })}>
		{#each kinds as kind (kind)}
			<button
				aria-label={t('Add {kind}', { kind: t(KIND_LABEL[kind]).toLowerCase() })}
				aria-expanded={kind === 'character' && templates.length ? choosing : undefined}
				onclick={() => (kind === 'character' && choosing ? (choosing = false) : add(kind))}
			>
				<Icon name="plus" />{t(KIND_LABEL[kind])}
			</button>
		{/each}
	</div>
	{#if choosing && templates.length}
		<ul
			aria-label={t('Start the character from')}
			{@attach (el) => el.scrollIntoView({ block: 'nearest' })}
		>
			<li>
				<button class="start" onclick={() => add('character')}>{t('An empty sheet')}</button>
			</li>
			{#each templates as x (x.id)}
				<li>
					<button
						class="start"
						onclick={() => {
							choosing = false;
							game.send({ t: 'addFrom', parent: thing.id, template: x.id });
						}}
					>
						<Preview thing={x.thing} />
						<span>{x.thing.name}</span>
					</button>
					<button
						class="drop quiet"
						aria-label={t('Remove the template {name}', { name: x.thing.name })}
						data-tip={t('Remove this template')}
						onclick={() => game.send({ t: 'dropTemplate', template: x.id })}
					>
						<Icon name="close" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#if thing.inside && (thing.edit || held.length)}
	<Part
		id="holds"
		title={t('Holds')}
		glance={counts}
		adds={thing.edit
			? { does: t('Add to {thing}', { thing: thing.name }), form, first: !held.length }
			: undefined}
	>
		<Holds {game} {thing} />
	</Part>
{/if}

<style>
	.count {
		display: flex;
		align-items: center;
		gap: 3px;
	}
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
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 6px;
		margin-top: 8px;
	}
	li {
		position: relative;
	}
	.start {
		display: grid;
		gap: 4px;
		align-content: center;
		width: 100%;
		height: 100%;
		min-height: 118px;
		padding: 8px;
		border: 1px solid var(--hair);
		background: var(--soft);
		text-align: center;
		overflow-wrap: anywhere;
	}
	@media (hover: hover) {
		.start:hover {
			border-color: var(--ink);
		}
	}
	.drop {
		position: absolute;
		top: 0;
		right: 0;
	}
	.drop :global(svg) {
		width: 10px;
		height: 10px;
	}
	.add :global(svg) {
		width: 10px;
		height: 10px;
		stroke-width: 2.5;
	}
</style>
