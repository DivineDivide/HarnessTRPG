<script module lang="ts">
	export const order = 80;
</script>

<script lang="ts">
	import { arranged } from '../../worker/spots';
	import Select from '../Select.svelte';
	import { t } from '../text';
	import type { SettingsProps } from '.';

	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
</script>

{#if arranged(thing)}
	<div class="line">
		<label for={uid}>{t('Its name')}</label>
		<Select
			id={uid}
			value={field.hideLabel ? 'hidden' : 'shown'}
			options={[
				{ value: 'shown', label: t('Shown on the sheet') },
				{ value: 'hidden', label: t('Hidden on the sheet') }
			]}
			onpick={(to) =>
				game.send({
					t: 'place',
					id: thing.id,
					at: [{ id: field.id, hideLabel: to === 'hidden' }]
				})}
		/>
	</div>
{/if}
