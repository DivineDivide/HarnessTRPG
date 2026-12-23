<script lang="ts">
	import { valueOf, type Row } from '../../../worker/fields';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';

	let { field, id }: ValueProps = $props();
</script>

<Shown {id} text={t('Rows: {n}', { n: (valueOf(field) as Row[]).length })} />
