<script lang="ts">
	import { ACCOUNTS, account, label } from '../accounts';
	import Select from '../Select.svelte';
	import { t } from '../text';

	let { me = $bindable() }: { me: string } = $props();

	function pick(a: string) {
		me = a;
		account.set(a);
	}
</script>

<div class="line">
	<label for="me">{t('You are')}</label>
	<Select
		id="me"
		value={me}
		options={ACCOUNTS.map((a) => ({ value: a, label: label(a) }))}
		onpick={pick}
	/>
</div>

<style>
	.line {
		margin-top: 24px;
	}
	label {
		width: 56px;
	}
</style>
