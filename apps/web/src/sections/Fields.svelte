<script module lang="ts">
	export const order = 40;
</script>

<script lang="ts">
	import { labelOf, type FieldKind } from '../../worker/fields';
	import { KIND_NAME, PICKABLE } from '../../worker/kinds';
	import Part from '../detail/Part.svelte';
	import FieldRow from '../FieldRow.svelte';
	import Icon from '../Icon.svelte';
	import { SETTINGS } from '../kinds';
	import Select from '../Select.svelte';
	import { fieldName, t } from '../text';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	const uid = $props.id();
	const kinds = $derived([
		{ value: '', label: t('Kind: by its value') },
		...PICKABLE.map((kind) => ({ value: kind, label: t(KIND_NAME[kind]) }))
	]);
	let label = $state('');
	let text = $state('');
	let kind = $state('');
	/** The field just added, when its kind has more to set up, such as a choice's list. */
	let fresh = $state('');

	/** More fields than fit on a screen are found by name. */
	const MANY = 15;
	let find = $state('');
	const found = $derived.by(() => {
		const part = thing.fields.length > MANY ? find.trim().toLowerCase() : '';
		const has = (name: string) => name.toLowerCase().includes(part);
		return part ? thing.fields.filter((f) => has(labelOf(f)) || has(fieldName(f))) : thing.fields;
	});

	function add(e: SubmitEvent) {
		e.preventDefault();
		if (!label.trim()) return;
		const picked = kind ? { kind: kind as FieldKind } : {};
		game.send({ t: 'addField', id: thing.id, label, text, ...picked });
		fresh = kind && SETTINGS[kind as FieldKind] ? label.trim() : '';
		label = text = kind = '';
	}
</script>

{#snippet count()}{thing.fields.length || ''}{/snippet}

{#snippet form()}
	<form onsubmit={add}>
		<input
			aria-label={t("New field's name")}
			placeholder={t('New field')}
			autocomplete="off"
			bind:value={label}
		/>
		<input
			aria-label={t("New field's value")}
			placeholder={kind ? t('Its value') : t('50 or 9/12')}
			autocomplete="off"
			bind:value={text}
		/>
		<div class="kind">
			<Select id="{uid}-kind" value={kind} options={kinds} onpick={(to) => (kind = to)} />
		</div>
		<button class="btn" disabled={!label.trim()}><Icon name="plus" />{t('Add field')}</button>
	</form>
{/snippet}

{#if !thing.inside}
	<p class="muted">{t("You can't look inside.")}</p>
{:else if thing.fields.length || thing.edit}
	<Part
		id="fields"
		title={t('Fields')}
		glance={count}
		adds={thing.edit ? { does: t('Add a field'), form } : undefined}
	>
		{#if thing.fields.length > MANY}
			<input
				class="find"
				type="search"
				aria-label={t('Find a field')}
				placeholder={t('Find a field')}
				autocomplete="off"
				bind:value={find}
			/>
		{/if}
		{#each found as f (f.id)}
			<FieldRow {game} {thing} field={f} full fresh={f.label === fresh} />
		{:else}
			{#if find}<p class="muted">{t('No field is called that.')}</p>{/if}
		{/each}
	</Part>
{/if}

<style>
	.find {
		width: 100%;
		margin-bottom: 6px;
	}
	form {
		display: grid;
		grid-template-columns: 1.4fr 1fr;
		align-items: center;
		gap: 6px;
		margin-top: 6px;
	}
	input:first-child,
	.kind {
		margin-left: -6px;
	}
	form :global(.btn svg) {
		width: 12px;
		height: 12px;
	}
</style>
