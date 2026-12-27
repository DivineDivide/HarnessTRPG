<script module lang="ts">
	export const order = 10;
</script>

<script lang="ts">
	import type { ViewThing } from '../../worker/protocol';
	import Part from '../detail/Part.svelte';
	import { wiresOf, type Wire } from '../detail/wires';
	import Icon from '../Icon.svelte';
	import { t } from '../text';
	import ThingButton from '../ThingButton.svelte';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	interface Node {
		thing: ViewThing;
		/** Joined by holding, by what one reads of the other, or by both. */
		held: boolean;
		wire?: Wire;
		tip: string;
	}
	/** As many on a side as stay small. */
	const FEW = 5;
	const MIDDLE = 44;
	const REACH = 24;

	let width = $state(0);
	/** The sides that show all they have. */
	let all = $state({ into: false, out: false });
	/** The node whose line stands out, by its side and thing. */
	let lit = $state('');

	const holder = $derived(thing.parent ? game.things.get(thing.parent) : undefined);
	const holds = $derived(game.holds(thing.id));
	const wires = $derived(wiresOf(game.things, thing));

	const says = (wire: Wire | undefined, takes: boolean): string[] =>
		(wire?.links ?? []).slice(0, 4).map(({ by, of }) => {
			if (!of) return t('{field} hears it', { field: by });
			return takes
				? t('{field} reads its {other}', { field: by, other: of })
				: t('Its {other} reads {field}', { field: of, other: by });
		});
	function node(x: ViewThing, held: string, wire: Wire | undefined, takes: boolean): Node {
		const more = [held, ...says(wire, takes)].filter(Boolean);
		return { thing: x, held: !!held, wire, tip: [x.name, ...more].join(' · ') };
	}
	const by = (list: Wire[], id: string) => list.find((w) => w.thing.id === id);

	// What it holds is on its right, also where it hears a press of it.
	const into = $derived([
		...(holder
			? [node(holder, t('Holds {thing}', { thing: thing.name }), by(wires.takes, holder.id), true)]
			: []),
		...wires.takes
			.filter((w) => w.thing.id !== holder?.id && w.thing.parent !== thing.id)
			.map((w) => node(w.thing, '', w, true))
	]);
	const out = $derived([
		...holds.map((x) => {
			const heard = by(wires.takes, x.id);
			return node(
				x,
				t('In {thing}', { thing: thing.name }),
				heard ?? by(wires.gives, x.id),
				!!heard
			);
		}),
		...wires.gives
			.filter((w) => w.thing.parent !== thing.id)
			.map((w) => node(w.thing, '', w, false))
	]);
	const cut = (list: Node[], whole: boolean) =>
		whole || list.length <= FEW ? list : list.slice(0, FEW - 1);
	const left = $derived(cut(into, all.into));
	const right = $derived(cut(out, all.out));

	/** The height of a row: a finger's where a finger presses. */
	let row = $state(30);
	const lines = $derived((n: Node[], of: Node[]) => n.length + (n.length < of.length ? 1 : 0));
	const height = $derived(Math.max(lines(left, into), lines(right, out), 2) * row);
	const side = $derived((width - MIDDLE) / 2 - REACH);
	const centre = $derived(width / 2);

	const y = (i: number, of: number) => (height - of * row) / 2 + (i + 0.5) * row;
	function curve(at: number, from: number, to: number): string {
		const bend = (to - from) / 2;
		return `M${from} ${at}C${from + bend} ${at} ${to - bend} ${height / 2} ${to} ${height / 2}`;
	}
</script>

{#snippet column(nodes: Node[], of: Node[], where: 'into' | 'out', called: string)}
	<ul class={where} aria-label={called} style:width="{side}px">
		{#each nodes as n (n.thing.id)}
			{@const key = `${where} ${n.thing.id}`}
			<li
				class:wired={!!n.wire}
				onpointerenter={() => (lit = key)}
				onpointerleave={() => (lit = '')}
				onfocusin={() => (lit = key)}
				onfocusout={() => (lit = '')}
			>
				<ThingButton {game} thing={n.thing} look="row" tip={n.tip} />
			</li>
		{/each}
		{#if nodes.length < of.length}
			<li>
				<button class="more" onclick={() => (all[where] = true)}>
					{t('{n} more', { n: of.length - nodes.length })}
				</button>
			</li>
		{/if}
	</ul>
{/snippet}

{#if thing.kind !== 'room' && (into.length || out.length)}
	<Part id="around" title={t('Around it')}>
		<div class="around" style:height="{height}px" bind:clientWidth={width}>
			<span class="probe" bind:clientHeight={row}></span>
			{#if width}
				<svg {width} {height} aria-hidden="true">
					{#each left as n, i (n.thing.id)}
						<path
							class:wire={!n.held}
							class:both={n.held && n.wire}
							class:lit={lit === `into ${n.thing.id}`}
							d={curve(y(i, lines(left, into)), side, centre - MIDDLE / 2)}
						/>
					{/each}
					{#each right as n, i (n.thing.id)}
						<path
							class:wire={!n.held}
							class:both={n.held && n.wire}
							class:lit={lit === `out ${n.thing.id}`}
							d={curve(y(i, lines(right, out)), width - side, centre + MIDDLE / 2)}
						/>
					{/each}
				</svg>
				{@render column(
					left,
					into,
					'into',
					t('What {thing} is in or reads', { thing: thing.name })
				)}
				<span class="it" class:person={thing.kind === 'character'} aria-hidden="true">
					{#if thing.picture}
						<img src={thing.picture} alt="" referrerpolicy="no-referrer" />
					{:else}
						<Icon name={thing.kind} />
					{/if}
				</span>
				{@render column(right, out, 'out', t('What {thing} holds or feeds', { thing: thing.name }))}
			{/if}
		</div>
	</Part>
{/if}

<style>
	.around {
		position: relative;
	}
	.probe {
		position: absolute;
		visibility: hidden;
		height: var(--hit);
	}
	svg {
		position: absolute;
		inset: 0;
	}
	path {
		fill: none;
		stroke: var(--muted);
		stroke-width: 1.2;
	}
	.wire {
		stroke: var(--red);
		stroke-dasharray: 4 3;
	}
	.both {
		stroke: var(--red);
	}
	.lit {
		stroke-width: 2.6;
	}
	ul {
		position: absolute;
		top: 50%;
		transform: translateY(-50%);
	}
	.into {
		left: 0;
	}
	/* Against its line, as those on the right are. */
	.into li {
		justify-content: flex-end;
	}
	.into li :global(.thing) {
		flex: 0 1 auto;
	}
	.out {
		right: 0;
	}
	li {
		display: flex;
		align-items: center;
		height: var(--hit);
	}
	li :global(.thing) {
		min-width: 0;
		gap: 5px;
		padding: 3px 4px;
	}
	li :global(.thing svg) {
		width: 15px;
		height: 15px;
	}
	.more {
		width: 100%;
		min-height: var(--hit);
		padding: 0 4px;
		color: var(--muted);
		text-align: left;
		text-decoration: underline dotted 1px;
		text-underline-offset: 3px;
	}
	.it {
		position: absolute;
		top: 50%;
		left: 50%;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		overflow: hidden;
		border: var(--edge);
		border-radius: var(--corner);
		background: var(--paper);
		transform: translate(-50%, -50%);
	}
	.person {
		border-radius: var(--face-corner);
		background: var(--ink);
		color: var(--paper);
	}
	.it img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.it > :global(svg) {
		position: static;
		width: 22px;
		height: 22px;
	}
</style>
