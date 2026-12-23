<script module lang="ts">
	export const order = 50;
</script>

<script lang="ts">
	import FormulaBox from '../formula/FormulaBox.svelte';
	import { t } from '../text';
	import type { SettingsProps } from '.';

	let { game, thing, field }: SettingsProps = $props();
</script>

<FormulaBox
	{game}
	{thing}
	{field}
	part="showIf"
	label={t('Shown if')}
	placeholder={t('=HP<1')}
	wrong={field.offWhy && `${t(field.offWhy)} ${t('It stays hidden meanwhile.')}`}
/>
{#if field.off && !field.offWhy}
	<p class="muted">{t('Not shown now. Only people who may change it see it here.')}</p>
{/if}
