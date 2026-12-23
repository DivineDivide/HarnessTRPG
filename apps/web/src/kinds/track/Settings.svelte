<script lang="ts">
	import { plainName } from 'engine/markdown';
	import { valueOf } from '../../../worker/fields';
	import type { SettingsProps } from '../../settings';
	import { t } from '../../text';
	import Stepper from '../Stepper.svelte';
	import { Typed, willBe } from '../typed.svelte';

	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => String((valueOf(field) as boolean[]).length),
		willBe,
		'boxes'
	);
</script>

<div class="line">
	<label for={uid}>{t('Boxes')}</label>
	<Stepper {typed} id={uid} name={t('Boxes of {field}', { field: plainName(field.label) })} />
</div>
