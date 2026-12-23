<script lang="ts">
	import type { SettingsProps } from '../../settings';
	import { t } from '../../text';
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
	<label for={uid}>{t('Its list')}</label>
	<textarea
		id={uid}
		placeholder={t('One choice a line')}
		bind:value={typed.draft}
		onfocus={typed.begin}
		onblur={typed.commit}></textarea>
</div>

<style>
	.line {
		align-items: start;
	}
	label {
		padding-top: 4px;
	}
	textarea {
		min-height: 3lh;
	}
</style>
