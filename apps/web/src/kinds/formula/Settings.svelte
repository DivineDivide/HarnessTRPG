<script lang="ts">
	import FormulaBox from '../../formula/FormulaBox.svelte';
	import type { SettingsProps } from '../../settings';
	import { t } from '../../text';

	let { game, thing, field }: SettingsProps = $props();
</script>

<FormulaBox
	{game}
	{thing}
	{field}
	part="formula"
	label={t('Formula')}
	placeholder={t('=10+Might')}
	wrong={field.why && `${field.value} ${t(field.why)}`}
/>
