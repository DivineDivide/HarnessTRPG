<script module lang="ts">
	export const order = 10;
</script>

<script lang="ts">
	import { fieldLabel, t } from '../text';
	import { Typed } from '../kinds/typed.svelte';
	import TypedInput from '../kinds/TypedInput.svelte';
	import type { SettingsProps } from '.';

	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => fieldLabel(field),
		undefined,
		'renameField'
	);
</script>

<div class="line">
	<label for={uid}>{t('Name')}</label>
	<TypedInput {typed} id={uid} tip={t('**bold** and *slanted* work here.')} />
</div>
