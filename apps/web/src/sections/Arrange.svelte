<script module lang="ts">
	export const order = 70;
</script>

<script lang="ts">
	import { t } from '../text';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	let naming = $state(false);

	function save(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault();
		const name = String(new FormData(e.currentTarget).get('name')).trim();
		if (!name) return;
		game.send({ t: 'keepTemplate', id: thing.id, name });
		naming = false;
	}
</script>

{#if thing.kind === 'character' && game.me.gm}
	<div class="template">
		{#if naming}
			<form onsubmit={save}>
				<input
					name="name"
					aria-label={t('Name of the template')}
					autocomplete="off"
					maxlength="80"
					value={thing.name}
					{@attach (el) => el.select()}
				/>
				<button class="btn main">{t('Save')}</button>
				<button type="button" class="btn" onclick={() => (naming = false)}>{t('Cancel')}</button>
			</form>
			<p class="muted">{t('Its fields, tabs and Moves, without their values.')}</p>
		{:else}
			<button class="btn" onclick={() => (naming = true)}>{t('Save as template')}</button>
		{/if}
	</div>
{/if}

<style>
	.template {
		margin-top: 14px;
	}
	form {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	p {
		margin-top: 4px;
	}
</style>
