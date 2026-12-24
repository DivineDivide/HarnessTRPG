<script module lang="ts">
	export const order = 40;
</script>

<script lang="ts">
	import FormulaBox from '../formula/FormulaBox.svelte';
	import { t } from '../text';
	import type { SettingsProps } from '.';

	let { game, thing, field }: SettingsProps = $props();
</script>

{#if field.kind === 'choice' && !field.from}
	<FormulaBox
		{game}
		{thing}
		{field}
		part="formula"
		label={t('List from a formula')}
		placeholder={t('=IF(Class="Mage","Fire, Ice","Sword, Bow")')}
		wrong={field.why && t(field.why)}
	/>
{/if}
