<script lang="ts">
	// Where a visitor picks the site's language, each called by its own name.
	import { language, LANGUAGES, speak } from './language.svelte';
	import Select from './Select.svelte';
	import { t } from './text';

	const uid = $props.id();
</script>

<div class="line">
	<label for={uid}>{t('Language')}</label>
	<Select
		id={uid}
		value={language.id}
		options={LANGUAGES.map(({ id, name }) => ({ value: id, label: name }))}
		onpick={(id) => void speak(id as typeof language.id)}
	/>
</div>
