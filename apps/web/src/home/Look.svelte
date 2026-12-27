<script lang="ts">
	// Where a visitor picks how the site looks. Until then it follows their computer.
	import LanguagePick from '../LanguagePick.svelte';
	import { LOOKS, savedLook, wear } from '../looks/looks';
	import { t } from '../text';

	let on = $state(savedLook());

	/** System is both of the looks it can become, half of each. */
	const HALVES = { light: 'M12 1a11 11 0 0 0 0 22z', dark: 'M12 1a11 11 0 0 1 0 22z' };
</script>

{#snippet worn(id: string)}
	<g data-look={id}>
		<circle class="paper" cx="12" cy="12" r="11" />
		<path class="bar" d="M1 12a11 11 0 0 1 22 0z" />
		<circle class="acts" cx="12" cy="12" r="4.5" />
	</g>
{/snippet}

<div class="picks">
	<div class="line">
		<span class="label" id="look">{t('Look')}</span>
		<div class="looks" role="radiogroup" aria-labelledby="look">
			{#each LOOKS as look (look.id)}
				<label data-tip={t(look.name)}>
					<input
						type="radio"
						name="look"
						value={look.id}
						aria-label={t(look.name)}
						bind:group={on}
						onchange={() => wear(look.id)}
					/>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						{#if look.id === 'system'}
							{#each Object.entries(HALVES) as [half, d] (half)}
								<clipPath id="look-{half}"><path {d} /></clipPath>
								<g clip-path="url(#look-{half})">{@render worn(half)}</g>
							{/each}
						{:else}
							{@render worn(look.id)}
						{/if}
						<circle class="edge" cx="12" cy="12" r="11" />
					</svg>
				</label>
			{/each}
		</div>
	</div>
	<LanguagePick />
</div>

<style>
	.picks {
		margin-top: 36px;
		padding-top: 12px;
		border-top: 1px solid var(--hair);
	}
	/* A finger's swatches may need a line of their own. */
	.line {
		flex-wrap: wrap;
	}
	.looks {
		display: flex;
		flex: 1;
		justify-content: space-between;
		margin-right: -4px;
	}
	label {
		position: relative;
		display: grid;
		place-items: center;
		width: calc(var(--hit) - 4px);
		height: var(--hit);
	}
	/* Over the whole swatch and unseen: the keys, the touch and the name stay the browser's. */
	input {
		position: absolute;
		z-index: 1;
		inset: 0;
		height: 100%;
		opacity: 0;
		cursor: pointer;
	}
	svg {
		width: 20px;
		height: 20px;
		border-radius: 50%;
	}
	label:has(:checked) svg {
		outline: 2px solid var(--ink);
		outline-offset: 2px;
	}
	label:has(:focus-visible) svg {
		outline: 2px solid var(--red);
		outline-offset: 2px;
	}
	/* The look of the page around it, so that a white swatch shows on white paper. */
	.edge {
		fill: none;
		stroke: var(--muted);
	}
	.paper {
		fill: var(--paper);
	}
	.bar {
		fill: var(--bar);
	}
	.acts {
		fill: var(--red);
		stroke: var(--paper);
		stroke-width: 1.5;
	}
</style>
