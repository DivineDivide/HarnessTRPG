<script lang="ts">
	import { tagsIn } from 'engine/doc';
	import { plainName } from 'engine/markdown';
	import { tick } from 'svelte';
	import { valueOf } from '../../../worker/fields';
	import Icon from '../../Icon.svelte';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import { Soon } from '../soon.svelte';
	import { Typed } from '../typed.svelte';

	let { game, thing, field, id }: ValueProps = $props();
	const tags = new Soon(
		() => game,
		() => valueOf(field) as string[]
	);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => '',
		(text) => {
			tags.show([...new Set([...tags.value, ...tagsIn(text)])]);
			return '';
		},
		'tag'
	);

	function remove(tag: string) {
		game.send({ t: 'untag', id: thing.id, field: field.id, tag });
		tags.show(tags.value.filter((x) => x !== tag));
	}
</script>

<span class="value" id={thing.edit ? undefined : id}>
	{#each tags.value as tag, i (i)}
		<span class="tag">
			{tag}
			{#if thing.edit}
				<button type="button" aria-label={t('Remove {tag}', { tag })} onclick={() => remove(tag)}>
					<Icon name="close" />
				</button>
			{/if}
		</span>
	{/each}
	{#if thing.edit}
		<!-- Enter keeps the box, ready for the next one. -->
		<input
			{id}
			aria-label={t('Add to {field}', { field: plainName(field.label) })}
			placeholder={t('Add')}
			data-tip={t('A comma parts two of them.')}
			autocomplete="off"
			bind:value={typed.draft}
			onfocus={typed.begin}
			onblur={typed.commit}
			onkeydown={(e) => {
				if (e.key !== 'Enter' || e.isComposing) return;
				const box = e.currentTarget;
				typed.commit();
				typed.begin();
				// The others saw it being typed, and it is a tag now.
				void tick().then(() => game.together.type(box));
			}}
		/>
	{/if}
</span>

<style>
	.value {
		display: flex;
		flex: 4 1 0;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		padding: 3px 0 3px 6px;
	}
	.tag {
		display: inline-flex;
		align-items: center;
		min-height: 24px;
		padding: 0 8px;
		overflow-wrap: anywhere;
		border: var(--tag-edge);
		border-radius: var(--tag-corner);
		corner-shape: var(--corner-shape);
	}
	.tag:has(button) {
		padding-right: 0;
	}
	button {
		display: grid;
		flex: none;
		place-items: center;
		width: 24px;
		min-height: calc(var(--hit) - 8px);
		color: var(--muted);
	}
	@media (hover: hover) {
		button:hover {
			color: var(--red);
		}
	}
	button :global(svg) {
		width: 9px;
		height: 9px;
		stroke-width: 2.5;
	}
	input {
		flex: 1 1 60px;
	}
</style>
