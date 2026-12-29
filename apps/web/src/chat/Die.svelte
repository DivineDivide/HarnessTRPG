<script lang="ts">
	import type { Face } from 'engine/dice';

	/** One die, drawn by how many faces it has. Without a face it is somebody else's secret. */
	let { face }: { face?: Face } = $props();

	const BOX = 'M7 2h18a5 5 0 0 1 5 5v18a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z';
	const SHAPES: Record<string, string> = {
		4: 'M16 3L30 28H2z',
		8: 'M16 2l14 14-14 14L2 16z',
		10: 'M16 2l14 12-14 16L2 14z',
		12: 'M16 2l14 10-5 17H7L2 12z',
		20: 'M16 2l13 7v14l-13 7-13-7V9z'
	};
	const [LOW, MID, HIGH] = [10, 16, 22];
	const PIPS: Record<number, [number, number][]> = {
		1: [[MID, MID]],
		2: [
			[LOW, LOW],
			[HIGH, HIGH]
		],
		3: [
			[LOW, LOW],
			[MID, MID],
			[HIGH, HIGH]
		],
		4: [LOW, HIGH].flatMap((x) => [LOW, HIGH].map((y): [number, number] => [x, y])),
		5: [
			...[LOW, HIGH].flatMap((x) => [LOW, HIGH].map((y): [number, number] => [x, y])),
			[MID, MID]
		],
		6: [LOW, HIGH].flatMap((x) => [9, 16, 23].map((y): [number, number] => [x, y]))
	};

	const [sides, came, off] = $derived(face ?? []);
	const best = $derived((sides === 'F' && came === 1) || (sides === 20 && came === 20));
</script>

<svg viewBox="0 0 32 32" aria-hidden="true" class:off class:best>
	<path class="shape" class:unknown={!face} d={SHAPES[sides ?? ''] ?? BOX} />
	{#if sides === 'F'}
		{#if came === 0}
			<circle class="blank" cx="16" cy="16" r="6" />
		{:else}
			<path class="sign" d="M10 16h12{came === 1 ? 'M16 10v12' : ''}" />
		{/if}
	{:else if sides === 6}
		{#each PIPS[came!] as [cx, cy] (`${cx} ${cy}`)}<circle class="pip" {cx} {cy} r="2.8" />{/each}
	{:else if face}
		<text x="16" y={sides === 4 ? 25 : 21}>{came}</text>
	{/if}
</svg>

<style>
	svg {
		display: block;
		flex: none;
		width: var(--die, 30px);
		height: var(--die, 30px);
	}
	.shape {
		fill: var(--paper);
		stroke: var(--ink);
		stroke-width: 1.6;
		stroke-linejoin: round;
	}
	.unknown {
		stroke-dasharray: 4 3;
	}
	.sign {
		fill: none;
		stroke: var(--ink);
		stroke-width: 3;
		stroke-linecap: round;
	}
	.blank {
		fill: none;
		stroke: var(--muted);
		stroke-width: 2;
	}
	.pip,
	text {
		fill: var(--ink);
	}
	text {
		font: 700 13px/1 var(--text);
		text-anchor: middle;
	}
	.best .shape {
		fill: var(--ink);
	}
	.best .sign {
		stroke: var(--paper);
	}
	.best text {
		fill: var(--paper);
	}
	/* One that was rolled and not kept. */
	.off {
		opacity: 0.32;
	}
</style>
