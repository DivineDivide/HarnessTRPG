<script module lang="ts">
	export const order = 40;
</script>

<script lang="ts">
	import FieldRow from '../FieldRow.svelte';
	import Icon from '../Icon.svelte';
	import { t } from '../text';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	let label = $state('');
	let text = $state('');

	function add(e: SubmitEvent) {
		e.preventDefault();
		if (!label.trim()) return;
		game.send({ t: 'addField', id: thing.id, label, text });
		label = text = '';
	}
</script>

{#if !thing.inside}
	<p class="muted">{t("You can't look inside.")}</p>
{:else if thing.fields.length || thing.edit}
	<h3>{t('Fields')}</h3>
	{#each thing.fields as f (f.id)}<FieldRow {game} {thing} field={f} full />{/each}
	{#if thing.edit}
		<form onsubmit={add}>
			<input
				aria-label={t("New field's name")}
				placeholder={t('New field')}
				autocomplete="off"
				bind:value={label}
			/>
			<input
				aria-label={t("New field's value")}
				placeholder={t('50 or 9/12')}
				autocomplete="off"
				bind:value={text}
			/>
			<button class="quiet" aria-label={t('Add field')} disabled={!label.trim()}>
				<Icon name="plus" />
			</button>
		</form>
	{/if}
{/if}

<style>
	form {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	form input:first-child {
		flex: 1.4;
		margin-left: -6px;
	}
	form input {
		flex: 1;
	}
	form :global(svg) {
		width: 14px;
		height: 14px;
	}
	form button:not(:disabled) {
		color: var(--red);
	}
</style>
