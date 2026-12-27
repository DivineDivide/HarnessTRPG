<script lang="ts">
	import { canHang } from 'engine/map';
	import Select, { type Option } from '../../Select.svelte';
	import type { SettingsProps } from '../../settings';
	import { t } from '../../text';
	import { sourceChoices } from '../table/sources';
	import { drawingOf } from './tree';

	/** Which table a tree draws, and what each of its rows hangs from. */
	let { game, thing, field }: SettingsProps = $props();
	const uid = $props.id();
	const on = $derived({ id: thing.id, field: field.id });

	const spots = $derived(drawingOf(field.nodes ?? []).spots);
	const loose = $derived(field.loose ?? []);
	const parents = $derived(Object.fromEntries(spots.map((s) => [s.id, s.up?.id ?? ''])));

	/** The row to hang: the one chosen, or else the next that is not on the tree yet. */
	let chosen = $state('');
	const row = $derived([...loose, ...spots].find((r) => r.id === chosen) ?? loose[0] ?? spots[0]);

	const OFF = 'off';
	const ROOT = 'root';
	const called = (name: string) => name || '—';
	const named = (id: string) => `row ${id}`;
	const rows = $derived<Option[]>([
		...loose.map((r) => ({ value: r.id, label: `${called(r.name)} · ${t('not on the tree')}` })),
		...spots.map((s) => ({ value: s.id, label: called(s.name), depth: s.depth }))
	]);
	const hooks = $derived<Option[]>(
		row
			? [
					{ value: OFF, label: t('Not on the tree') },
					{ value: ROOT, label: t('Nothing: it is a root') },
					...spots
						.filter((s) => canHang(parents, row.id, s.id))
						.map((s) => ({ value: named(s.id), label: called(s.name), depth: s.depth }))
				]
			: []
	);
	const hook = $derived(
		!row || !(row.id in parents) ? OFF : parents[row.id] ? named(parents[row.id]) : ROOT
	);

	function hang(to: string) {
		// One hung from the pile makes way for the next one there.
		if (!(row.id in parents)) chosen = '';
		const parent = to === OFF ? null : to === ROOT ? '' : to.slice(named('').length);
		game.send({ t: 'hang', ...on, row: row.id, parent });
	}
</script>

<div class="line">
	<label for="{uid}-from">{t('Its rows from')}</label>
	<Select
		id="{uid}-from"
		value={field.from ?? ''}
		options={sourceChoices(game, thing, field, field.from)}
		onpick={(from) => game.send({ t: 'treeFrom', ...on, from })}
	/>
</div>
{#if row}
	<div class="line">
		<label for="{uid}-row">{t('Row')}</label>
		<Select id="{uid}-row" value={row.id} options={rows} onpick={(id) => (chosen = id)} />
	</div>
	<div class="line">
		<label for="{uid}-hook">{t('Hangs from')}</label>
		<Select id="{uid}-hook" value={hook} options={hooks} onpick={hang} />
	</div>
{/if}
