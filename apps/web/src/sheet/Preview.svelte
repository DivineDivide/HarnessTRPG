<script lang="ts">
	import { bounds, type Box } from 'engine/layout';
	import type { Fixed } from '../../worker/fields';
	import { laidOut } from '../../worker/spots';
	import type { SystemField, SystemThing } from '../../worker/system';
	import { fieldLabel } from '../text';

	/** A template's first tab, small enough to pick it by. */
	let { thing }: { thing: Fixed<SystemThing> } = $props();

	const sheet = $derived(laidOut(thing as never) as Fixed<SystemThing>);
	const boxes = $derived.by(() => {
		const first = sheet.tabs![0].id;
		const fields = (sheet.fields ?? []) as Fixed<SystemField[]>;
		const all: { name: string; tab?: string; box?: Fixed<Box> }[] = [
			...fields.map((f) => ({ name: fieldLabel(f), tab: f.tab, box: f.box })),
			...(sheet.holds ?? []).map((x) => ({ name: x.name, ...x.spot }))
		];
		return all.flatMap((x) => (x.box && x.tab === first ? [{ name: x.name, ...x.box }] : []));
	});
	const all = $derived(bounds(boxes));
</script>

<svg viewBox="{all.x - 8} {all.y - 8} {all.w + 16} {all.h + 16}" aria-hidden="true">
	{#each boxes as b, i (i)}
		<rect x={b.x} y={b.y} width={b.w} height={b.h} />
		<text x={b.x + 10} y={b.y + 34}>{b.name}</text>
	{/each}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 84px;
	}
	rect {
		fill: var(--paper);
		stroke: var(--muted);
		stroke-width: 1px;
		vector-effect: non-scaling-stroke;
	}
	text {
		fill: var(--ink);
		font-size: 30px;
	}
</style>
