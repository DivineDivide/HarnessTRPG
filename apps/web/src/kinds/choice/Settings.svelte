<script lang="ts">
	import type { SettingsProps } from '../../settings';
	import { t } from '../../text';
	import Select from '../../Select.svelte';
	import { sourceChoices } from '../table/sources';
	import { Typed } from '../typed.svelte';

	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => field.choices?.join('\n') ?? '',
		undefined,
		'choices'
	);
</script>

<div class="line">
	<label for="{uid}-from">{t('Its list from')}</label>
	<Select
		id="{uid}-from"
		value={field.from ?? ''}
		options={sourceChoices(game, thing, field, field.from, t('Its own lines'))}
		onpick={(from) => game.send({ t: 'drawFrom', id: thing.id, field: field.id, from })}
	/>
</div>
{#if !field.from}
	<div class="line lines">
		<label for={uid}>{t('Its list')}</label>
		<textarea
			id={uid}
			placeholder={t('One choice a line')}
			bind:value={typed.draft}
			onfocus={typed.begin}
			onblur={typed.commit}></textarea>
	</div>
{/if}

<style>
	.lines {
		align-items: start;
	}
	.lines label {
		padding-top: 4px;
	}
	textarea {
		min-height: 3lh;
	}
</style>
