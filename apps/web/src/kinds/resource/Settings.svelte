<script lang="ts">
	import Select from '../../Select.svelte';
	import type { SettingsProps } from '../../settings';
	import { t } from '../../text';

	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
</script>

<div class="line">
	<label for={uid}>{t('Bar')}</label>
	<Select
		id={uid}
		value={field.bar === false ? 'no' : 'yes'}
		options={[
			{ value: 'yes', label: t('Shown') },
			{ value: 'no', label: t('Not shown') }
		]}
		onpick={(to) => game.send({ t: 'bar', id: thing.id, field: field.id, on: to === 'yes' })}
	/>
</div>
