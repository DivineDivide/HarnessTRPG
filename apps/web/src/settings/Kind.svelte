<script module lang="ts">
	export const order = 20;
</script>

<script lang="ts">
	import type { FieldKind } from '../../worker/fields';
	import { KIND_NAME, PICKABLE } from '../../worker/kinds';
	import Select from '../Select.svelte';
	import { t } from '../text';
	import type { SettingsProps } from '.';

	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
	/** A file may bring a kind nobody can pick here, which still has to show. */
	const kinds = $derived([...new Set([...PICKABLE, field.kind])]);
</script>

<div class="line">
	<label for={uid}>{t('Kind')}</label>
	<Select
		id={uid}
		value={field.kind}
		options={kinds.map((kind) => ({ value: kind, label: t(KIND_NAME[kind]) }))}
		onpick={(kind) =>
			game.send({ t: 'fieldKind', id: thing.id, field: field.id, kind: kind as FieldKind })}
	/>
</div>
