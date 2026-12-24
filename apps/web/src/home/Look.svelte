<script lang="ts">
	// Where a visitor picks how the site looks. Until then it follows their computer.
	import Icon from '../Icon.svelte';
	import LanguagePick from '../LanguagePick.svelte';
	import { LOOKS, savedLook, wear } from '../looks/looks';
	import { t } from '../text';

	let on = $state(savedLook());

	/** System is both of the looks it can become, side by side. */
	const samples = (id: string) => (id === 'system' ? ['light', 'dark'] : [id]);
</script>

<h2 id="look">{t('Look')}</h2>
<div class="looks" role="radiogroup" aria-labelledby="look">
	{#each LOOKS as look (look.id)}
		<label>
			<input
				type="radio"
				name="look"
				value={look.id}
				bind:group={on}
				onchange={() => wear(look.id)}
			/>
			{#each samples(look.id) as worn, i (worn)}
				<span class="sample window" data-look={worn}>
					<b class="bar names">{i === 0 ? t(look.name) : ''}</b>
					<span class="page" aria-hidden="true">
						<b class="names">{t('Aa')}</b>
						<span class="ruled">
							{#if on === look.id}<Icon name="check" />{/if}
						</span>
						<span class="btn main"></span>
					</span>
				</span>
			{/each}
		</label>
	{/each}
</div>
<p class="muted">{t('System follows your computer, light or dark.')}</p>
<LanguagePick />

<style>
	p {
		margin-bottom: 12px;
	}
	h2 {
		margin-top: 36px;
		padding-bottom: 6px;
		border-bottom: 2px solid var(--rule);
		font-size: 24px;
	}
	.looks {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
		margin-top: 14px;
	}
	label {
		position: relative;
		display: flex;
		height: 66px;
	}
	label:first-child {
		grid-column: span 2;
	}
	/* Over the whole sample and unseen: the keys, the touch and the name stay the browser's. */
	input {
		position: absolute;
		z-index: 1;
		inset: 0;
		height: 100%;
		opacity: 0;
		cursor: pointer;
	}
	label:has(:checked) {
		outline: 2px solid var(--ink);
		outline-offset: 3px;
	}
	label:has(:focus-visible) {
		outline-color: var(--red);
	}
	.sample {
		display: flex;
		flex: 1;
		flex-direction: column;
		overflow: hidden;
		border: var(--edge);
		box-shadow: var(--window-shadow);
	}
	.bar {
		height: 26px;
		padding: 0 8px;
		background: var(--bar);
		color: var(--on-bar);
		line-height: 26px;
		white-space: nowrap;
	}
	.page {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 8px;
		padding: 0 8px;
	}
	.page b {
		font-size: 18px;
	}
	.ruled {
		flex: 1;
		height: 17px;
		border-bottom: 1px solid var(--rule);
		text-align: center;
	}
	.ruled :global(svg) {
		width: 16px;
		height: 16px;
		stroke-width: 2.4;
	}
	.btn {
		width: 26px;
		min-height: 14px;
		padding: 0;
	}
	p {
		margin-top: 12px;
	}
	@media (max-width: 760px) {
		h2 {
			margin-top: 24px;
		}
		.looks {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		label:first-child {
			grid-column: span 3;
		}
	}
</style>
