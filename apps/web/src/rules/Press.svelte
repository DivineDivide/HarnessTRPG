<script lang="ts">
	import { fieldOf } from '../../worker/fields';
	import type { ViewColumn, ViewField, ViewRow, ViewThing } from '../../worker/protocol';
	import { say } from '../../worker/say';
	import type { Game } from '../game.svelte';
	import { t, told } from '../text';
	import { hints } from './hint';

	/**
	 * What one presses to use a Move, or a button in a row of a table. It says what a press will
	 * do on hover, on focus and to a finger held on it, and is grey when that is nothing.
	 */
	let {
		game,
		thing,
		cell,
		text,
		name,
		id,
		spelled = false
	}: {
		game: Game;
		thing: ViewThing;
		cell?: { field: ViewField; row: ViewRow; column: ViewColumn };
		/** Its words, when they are not just that it rolls. */
		text?: string;
		/** What is pressed: the Move, or the button and its row. */
		name?: string;
		id?: string;
		/** What its rules do stands under it, where there is room for that. */
		spelled?: boolean;
	} = $props();
	const uid = $props.id();

	const field = $derived(cell ? undefined : fieldOf(thing, 'Dice'));
	const dice = $derived(field && !field.off ? String(field.value ?? '').trim() : '');
	/** Of a Move that this person may only press, its dice aren't known here. */
	const rolls = $derived(!cell && (!!dice || !thing.inside));
	const dead = $derived.by(() => {
		if (cell) return cell.row.dead?.[cell.column.id];
		if (!thing.use) return say("{thing} isn't yours to use.", { thing: thing.name });
		return thing.does?.dead;
	});
	const lines = $derived(
		hints(game, thing, cell ? thing.presses?.[cell.column.id] : thing.does?.rules, cell?.field.id)
	);
	const tip = $derived(
		[dead && told(dead), ...(spelled ? [] : [dice, ...lines])].filter(Boolean).join('\n')
	);
	const label = $derived.by(() => {
		if (cell || !name) return name;
		return rolls ? t('Roll {move}', { move: name }) : t('Use {move}', { move: name });
	});

	function press() {
		if (dead) return game.tell(dead);
		const at = cell && { field: cell.field.id, row: cell.row.id, column: cell.column.id };
		game.ask({ t: 'press', id: thing.id, ...at });
	}
</script>

<!-- Grey and not disabled, so that the keys and a finger reach it too, and are told why. -->
<button
	{id}
	type="button"
	class="btn"
	class:main={!cell}
	aria-disabled={!!dead}
	aria-label={label}
	aria-describedby={spelled && lines.length ? `${uid}-does` : undefined}
	data-tip={tip || undefined}
	data-hold
	onclick={press}
>
	{text ?? (rolls ? t('Roll') : t('Use'))}
</button>
{#if spelled && lines.length}
	<ul id="{uid}-does" class="muted">
		{#each lines as line, i (i)}<li>{line}</li>{/each}
	</ul>
{/if}

<style>
	ul {
		flex: 1 0 100%;
		padding: 4px 0;
		overflow-wrap: anywhere;
	}
	/* A finger held on it reads what it does, and must not select its words. */
	button {
		max-width: 100%;
		overflow-wrap: anywhere;
		touch-action: manipulation;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.btn[aria-disabled='true'],
	.btn[aria-disabled='true']:hover {
		border-color: var(--hair);
		background: none;
		color: var(--muted);
		cursor: default;
	}
</style>
