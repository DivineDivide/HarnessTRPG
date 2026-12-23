<script lang="ts">
	import { untrack } from 'svelte';
	import type { ViewThing } from '../worker/protocol';
	import type { Field } from '../worker/tree';
	import type { Game } from './game.svelte';
	import Icon from './Icon.svelte';

	let {
		game,
		thing,
		field,
		removable = false,
		bare = false
	}: {
		game: Game;
		thing: ViewThing;
		field: Field;
		removable?: boolean;
		/** Only the text, as on a note's own page. */
		bare?: boolean;
	} = $props();

	/** Presses of − and + this close together are sent, and logged, as one change. */
	const STEP_MS = 600;

	const uid = $props.id();
	const number = $derived(typeof field.value === 'number');
	const long = $derived(field.key === 'Text');
	const max = $derived(field.max);
	let draft = $state('');
	let before = '';
	let typing = false;
	let steps = 0;
	let timer: ReturnType<typeof setTimeout>;

	// Someone else's change must not wipe what is being typed here.
	$effect(() => {
		void game.conn.answers;
		const now = String(field.value);
		untrack(() => {
			if (!typing && !steps) draft = now;
		});
	});
	$effect(() => sendSteps);

	const send = (value: string | null) =>
		game.send({ t: 'field', id: thing.id, key: field.key, value });

	function begin() {
		sendSteps();
		typing = true;
		before = draft;
	}

	function commit() {
		typing = false;
		if (draft !== before) send(draft);
		else draft = String(field.value);
	}

	function step(by: number) {
		steps += by;
		draft = String(Number(field.value) + steps);
		clearTimeout(timer);
		timer = setTimeout(sendSteps, STEP_MS);
	}

	function sendSteps() {
		clearTimeout(timer);
		if (steps) send(steps > 0 ? `+${steps}` : String(steps));
		steps = 0;
	}
</script>

<div class="field" class:bare class:tracked={max !== undefined}>
	{#if !bare}<label for={uid}>{field.key}</label>{/if}
	{#if !thing.edit}
		<span class="value" class:number id={uid}>{field.value}</span>
	{:else if long}
		<textarea id={uid} aria-label={field.key} bind:value={draft} onfocus={begin} onblur={commit}
		></textarea>
	{:else}
		{#if max !== undefined}
			<button class="step" aria-label="{field.key}, one less" onclick={() => step(-1)}>
				<Icon name="minus" />
			</button>
		{/if}
		<input
			id={uid}
			class:number
			autocomplete="off"
			placeholder={field.key === 'Picture' ? 'https://…' : ''}
			data-tip={number ? '7 sets it. −7 or +7 changes it. 7/10 makes it 7 of 10.' : undefined}
			bind:value={draft}
			onfocus={(e) => {
				begin();
				e.currentTarget.select();
			}}
			onblur={commit}
			onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
		/>
	{/if}
	{#if max !== undefined}
		<span class="muted of">of {max}</span>
		{#if thing.edit}
			<button class="step" aria-label="{field.key}, one more" onclick={() => step(1)}>
				<Icon name="plus" />
			</button>
		{/if}
		<span class="bar">
			<span style:width="{Math.min(100, Math.max(0, (Number(draft) / max) * 100 || 0))}%"></span>
		</span>
	{/if}
	{#if removable && thing.edit}
		<button class="x quiet" aria-label="Remove {field.key}" onclick={() => send(null)}>
			<Icon name="close" />
		</button>
	{/if}
</div>

<style>
	.field {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 6px;
		min-height: var(--hit);
		margin-bottom: 2px;
	}
	label {
		flex: 1 0 80px;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	input,
	.value {
		flex: 4 1 0;
	}
	.value {
		padding: 3px 6px;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.number {
		flex: none;
		width: 58px;
		font-size: 17px;
		font-weight: 600;
		text-align: right;
	}
	.tracked .number {
		width: 44px;
	}
	textarea {
		margin-top: 2px;
	}
	.bare textarea,
	.bare .value {
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		box-shadow: none;
		font-size: 17px;
		line-height: 1.5;
	}
	.of {
		flex: none;
	}
	.step {
		display: grid;
		flex: none;
		place-items: center;
		width: calc(var(--hit) - 6px);
		height: calc(var(--hit) - 6px);
		border: 1px solid var(--ink);
	}
	@media (hover: hover) {
		.step:hover {
			background: var(--ink);
			color: var(--paper);
		}
	}
	.step :global(svg) {
		width: 12px;
		height: 12px;
		stroke-width: 2.5;
	}
	.bar {
		flex: none;
		order: 1;
		width: 100%;
		height: 7px;
		margin: 3px 0 6px;
		border: 1px solid var(--ink);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--ink);
		transition: width 0.2s;
	}
	/* In the pane's margin, so that the values stay in line. */
	.x {
		position: absolute;
		top: 0;
		right: -14px;
		min-width: 14px;
		opacity: 0;
	}
	.field:hover .x,
	.x:focus-visible {
		opacity: 1;
	}
	.x :global(svg) {
		width: 10px;
		height: 10px;
	}
	@media (pointer: coarse) {
		.x {
			position: static;
			min-width: 28px;
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bar span {
			transition: none;
		}
	}
</style>
