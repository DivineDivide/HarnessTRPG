<script lang="ts">
	import type { ViewThing } from '../../worker/protocol';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { follow } from '../pointer';
	import { t } from '../text';
	import { placesOf } from './places';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const W = 150;
	const H = 58;
	const GAP = 22;
	const COLUMN = W + 2 * GAP;
	const LINE = H + GAP;
	const FACES = 5;

	const map = $derived(placesOf(thing, (id) => game.holds(id)));
	const width = $derived(Math.max(...map.places.map((p) => p.depth)) * COLUMN + W);
	const people = (place: ViewThing) => game.holds(place.id).filter((x) => x.kind === 'character');
	/** Until the click that a drag may end with is over: that one is no press. */
	let dragged = false;

	function down(e: PointerEvent, place: ViewThing) {
		if (e.button || place.id === thing.id) return;
		follow(
			e,
			{
				move: (m) => {
					dragged = true;
					game.carry(place, m.clientX, m.clientY);
				},
				up: () => game.drop(),
				end: () => {
					game.letGo();
					setTimeout(() => (dragged = false));
				}
			},
			e.pointerType !== 'mouse'
		);
	}

	function press(place: ViewThing) {
		if (dragged) return;
		if (place.go) game.ask({ t: 'go', id: place.id });
		else game.open(place.id);
	}
</script>

<div class="desk around">
	<div
		class="places"
		style:width="{width}px"
		style:height="{map.lines * LINE - GAP}px"
		data-surface
	>
		<svg aria-hidden="true">
			{#each map.places as { place, parent, depth, line } (place.id)}
				{#if parent}
					<path
						d="M{parent.depth * COLUMN + W} {parent.line * LINE + H / 2}h{GAP}V{line * LINE +
							H / 2}H{depth * COLUMN}"
					/>
				{/if}
			{/each}
		</svg>
		{#each map.places as { place, depth, line } (place.id)}
			{@const inside = people(place)}
			<button
				class="place"
				class:here={place.group}
				class:over={game.carried?.over === place.id}
				style:left="{depth * COLUMN}px"
				style:top="{line * LINE}px"
				style:width="{W}px"
				style:height="{H}px"
				aria-current={place.group ? 'location' : undefined}
				data-place={place.id}
				data-drop={place.id}
				data-tip={place.go
					? t('Take the group to {place}', { place: place.name })
					: t('Open {place}', { place: place.name })}
				onpointerdown={(e) => down(e, place)}
				onclick={() => press(place)}
			>
				{#if place.group}<span class="mark">{t('You are here')}</span>{/if}
				<span class="name"><Icon name="scene" /><b class="names">{place.name}</b></span>
				<span class="people">
					{#each inside.slice(0, FACES) as x (x.id)}
						<span class="face" role="img" aria-label={x.name} data-tip={x.name}>
							{#if x.picture}
								<img src={x.picture} alt="" draggable="false" referrerpolicy="no-referrer" />
							{:else}
								{[...x.name][0]}
							{/if}
						</span>
					{/each}
					{#if inside.length > FACES}<span class="muted">+{inside.length - FACES}</span>{/if}
				</span>
			</button>
		{/each}
	</div>
</div>

<style>
	.around {
		display: grid;
		width: max-content;
		min-width: 100%;
		min-height: 100%;
		padding: 24px 14px;
		place-content: safe center;
	}
	.places {
		position: relative;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	path {
		fill: none;
		stroke: var(--muted);
		stroke-width: 1.5;
	}
	.place {
		position: absolute;
		padding: 5px 9px;
		border: var(--btn-edge);
		background: var(--paper);
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	@media (hover: hover) {
		.place:hover {
			background: var(--soft);
		}
	}
	.here {
		border: 2px solid var(--red);
		padding: 4px 8px;
	}
	.place.over {
		background: var(--red-soft);
		box-shadow: inset 0 0 0 2px var(--red);
	}
	.mark {
		position: absolute;
		bottom: calc(100% - 4px);
		left: 8px;
		padding: 0 6px;
		background: var(--red);
		color: var(--on-red);
		font-size: 12px;
		font-weight: 600;
		line-height: 17px;
	}
	.name {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.name :global(svg) {
		width: 15px;
		height: 15px;
	}
	b {
		overflow: hidden;
		line-height: 1.4;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.people {
		display: flex;
		align-items: center;
		gap: 3px;
		height: 24px;
	}
	.face {
		width: 21px;
		height: 21px;
		overflow: hidden;
		font-size: 12px;
	}
	.face img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
