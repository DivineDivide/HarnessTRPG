<script module lang="ts">
	export const order = 60;
</script>

<script lang="ts">
	import { ruled, ruledColumns } from 'engine/rules';
	import { engineKind } from '../../worker/fields';
	import { namesIn, rowNames } from '../../worker/names';
	import type { ViewColumn, ViewRule } from '../../worker/protocol';
	import FormulaBox from '../formula/FormulaBox.svelte';
	import Icon from '../Icon.svelte';
	import { causeOf, causes, example, whenOf } from '../rules/hint';
	import Select from '../Select.svelte';
	import { t } from '../text';
	import type { SettingsProps } from '.';

	// A rule stands on what it changes: when this is pressed or turns, if that holds, do these.
	let {
		game,
		thing,
		field,
		row
	}: SettingsProps & {
		/** The table's columns, when `field` is one of them. */
		row?: readonly ViewColumn[];
	} = $props();
	const uid = $props.id();

	const takes = $derived(
		row
			? ruledColumns.includes(field.kind as ViewColumn['kind'])
			: field.kind !== 'clock' && ruled.includes(engineKind(field.kind))
	);
	const rules = $derived((field.rules ?? []) as readonly ViewRule[]);
	const heard = $derived(takes ? causes(game, thing) : []);
	const on = $derived({ id: thing.id, field: field.id });
	const hint = $derived(
		rules.length
			? example(field, [...rowNames(row ?? []), ...namesIn([...game.things.values()], thing.id)])
			: ''
	);

	/** One whose cause is gone, or kept from this person, still says that it has one. */
	const optionsFor = (cause: string) =>
		heard.some((o) => o.value === cause)
			? heard
			: [{ value: cause, label: t('Something gone or kept from you') }, ...heard];
	const calledBy = (cause: string) => optionsFor(cause).find((o) => o.value === cause)!.label;
</script>

{#if takes}
	<h4>{t('Rules')}</h4>
	{#each rules as rule, n (rule.id)}
		{@const cause = causeOf(rule.when)}
		{@const which = { ...on, rule: rule.id }}
		<div
			class="rule"
			role="group"
			aria-label={t('Rule {n}: when {cause}', { n: n + 1, cause: calledBy(cause) })}
		>
			<div class="line">
				<label for="{uid}-{rule.id}">{t('When')}</label>
				<Select
					id="{uid}-{rule.id}"
					value={cause}
					options={optionsFor(cause)}
					onpick={(to) => game.send({ t: 'ruleWhen', ...which, when: whenOf(to) })}
				/>
				<button
					type="button"
					class="quiet"
					aria-label={t('Remove rule {n}', { n: n + 1 })}
					onclick={() => game.send({ t: 'removeRule', ...which })}
				>
					<Icon name="close" />
				</button>
			</div>
			{#if rule.deaf}
				<p class="error">{t("Whoever wrote it can't see what it hears, so it never runs.")}</p>
			{/if}
			<FormulaBox
				{game}
				{thing}
				{field}
				{row}
				part="if"
				label={t('If')}
				placeholder={t('always')}
				rule={{
					text: rule.if ?? '',
					write: (text) => game.send({ t: 'ruleText', ...which, text })
				}}
			/>
			<!-- The empty box at the end is where the next line is typed. -->
			{#each [...rule.then, ''] as text, line (line)}
				<FormulaBox
					{game}
					{thing}
					{field}
					{row}
					part="then"
					label={line ? t('Do, line {n}', { n: line + 1 }) : t('Do')}
					placeholder={line ? t('and…') : hint}
					rule={{
						text,
						write: (text) => game.send({ t: 'ruleText', ...which, line, text }),
						unnamed: line > 0
					}}
				/>
			{/each}
		</div>
	{/each}
	{#if heard.length}
		<div class="add">
			<Select
				id="{uid}-add"
				value=""
				options={[{ value: '', label: t('Add a rule for when…') }, ...heard]}
				onpick={(to) => game.send({ t: 'addRule', ...on, when: whenOf(to) })}
			/>
		</div>
	{:else if !rules.length}
		<p class="muted">{t('A rule needs a Move, a clock or a button to hear.')}</p>
	{/if}
{/if}

<style>
	h4 {
		margin: 10px 0 2px;
		color: var(--muted);
		font: inherit;
	}
	.rule {
		margin-bottom: 10px;
		padding-left: 10px;
		border-left: 2px solid var(--hair);
	}
	.line {
		margin-bottom: 0;
	}
	.line > label {
		width: auto;
	}
	.rule :global(.formula) {
		margin-top: 2px;
	}
	.quiet :global(svg) {
		width: 12px;
		height: 12px;
	}
</style>
