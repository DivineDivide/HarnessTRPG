<script module lang="ts">
	export const order = 90;
</script>

<script lang="ts">
	import Part from '../detail/Part.svelte';
	import CopyPicture from '../files/CopyPicture.svelte';
	import Pick from '../files/Pick.svelte';
	import Icon from '../Icon.svelte';
	import { written } from '../shortcuts.svelte';
	import { t } from '../text';
	import type { SectionProps } from '.';

	/** What is done with a thing between games: copies, files, a template, and its end. */
	let { game, thing }: SectionProps = $props();

	const holder = $derived(thing.parent ? game.things.get(thing.parent) : undefined);
	const holds = $derived(game.holds(thing.id).length);
	const copies = $derived(thing.edit && holder?.edit);
	const shapes = $derived(thing.kind === 'character' && game.me.gm);
	let removing = $state(false);
	let naming = $state(false);

	function save(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault();
		const name = String(new FormData(e.currentTarget).get('name')).trim();
		if (!name) return;
		game.send({ t: 'keepTemplate', id: thing.id, name });
		naming = false;
	}
</script>

{#if thing.kind !== 'room' && (thing.inside || thing.edit)}
	<Part id="more" title={t('More')}>
		<div class="buttons">
			{#if copies}
				<button
					class="btn"
					data-tip="{t('Copy')} ({written('mod+d')})"
					onclick={() => game.send({ t: 'copy', id: thing.id })}
				>
					<Icon name="copy" />{t('Copy')}
				</button>
			{/if}
			{#if thing.inside}
				<button class="btn" onclick={() => game.ask({ t: 'export', id: thing.id })}>
					<Icon name="save" />{t('Export file')}
				</button>
				{#if thing.edit && thing.kind !== 'move'}
					<Pick disabled={game.taking.reading} pick={(files) => game.taking.take(files, thing.id)}>
						<Icon name="file" />{game.taking.reading ? t('Reading…') : t('Add a file')}
					</Pick>
				{/if}
				{#if thing.kind !== 'scene'}<CopyPicture {game} {thing} />{/if}
			{/if}
			{#if shapes && !naming}
				<button class="btn" onclick={() => (naming = true)}>
					<Icon name="arrange" />{t('Save as template')}
				</button>
			{/if}
			{#if thing.edit && !removing}
				<button
					class="btn"
					data-tip="{t('Remove')} ({written('delete')})"
					onclick={() => (removing = true)}
				>
					<Icon name="bin" />{t('Remove…')}
				</button>
			{/if}
		</div>
		{#if shapes && naming}
			<form class="template" onsubmit={save}>
				<input
					name="name"
					aria-label={t('Name of the template')}
					autocomplete="off"
					maxlength="80"
					value={thing.name}
					{@attach (el) => el.select()}
				/>
				<button class="btn main">{t('Save')}</button>
				<button type="button" class="btn" onclick={() => (naming = false)}>{t('Cancel')}</button>
			</form>
			<p class="muted">{t('Its fields, tabs and Moves, without their values.')}</p>
		{/if}
		{#if removing}
			<div class="buttons sure">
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
			</div>
		{/if}
	</Part>
{/if}

<style>
	form {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 8px;
	}
	p {
		margin-top: 4px;
	}
	.sure {
		margin-top: 8px;
	}
</style>
