<script lang="ts">
	import { FormulaError, highlight, nameOf, render, suggest, type Name } from 'engine/formula';
	import { tick, untrack } from 'svelte';
	import { namesIn, readTyped, rowNames, type Part } from '../../worker/names';
	import type { ViewColumn } from '../../worker/protocol';
	import type { SettingsProps } from '../settings';
	import { fieldLabel, t, told } from '../text';
	import { say, type Words } from '../../worker/say';

	// A formula is typed with names and kept with ids. One that can't be read isn't sent: the
	// box keeps what was typed and says what is wrong.
	let {
		game,
		thing,
		field,
		part,
		label,
		placeholder,
		wrong,
		row = [],
		rule
	}: SettingsProps & {
		/** Which of the field's texts it writes. */
		part: 'formula' | 'showIf' | Exclude<Part, 'formula'>;
		label: string;
		placeholder: string;
		/** What is the matter with it as it stands. */
		wrong?: string;
		/** The table's columns, when it is worked out row by row. */
		row?: readonly ViewColumn[];
		/** One part of a rule, which may roll dice: as it stands, and what keeps it anew. */
		rule?: { text: string; write: (text: string) => void; unnamed?: boolean };
	} = $props();

	const uid = $props.id();
	let box: HTMLTextAreaElement;
	let typing = $state(false);
	let problem = $state<Words>('');
	let caret = $state(0);
	/** Suggestions come with typing, and go when one is taken or put aside. */
	let asking = $state(false);
	let at = $state(0);

	const things = $derived(game.conn.view?.things ?? []);
	const names = $derived([
		...rowNames(row),
		...namesIn(things, thing.id).map((n) => {
			const shown = n.given ? n.label : fieldLabel(n);
			return shown === n.label ? n : { ...n, shown };
		})
	]);
	const stored = $derived(rule ? rule.text : (field[part as 'formula'] ?? ''));
	const written = (text: string) => text && `${rule ? '' : '='}${render(text, names)}`;
	let text = $state(untrack(() => written(stored)));

	// What someone else makes of it shows, unless this box holds words not sent yet.
	$effect(() => {
		void game.conn.answers;
		const next = written(stored);
		untrack(() => {
			if (!typing && !problem) text = next;
		});
	});

	/** Something a rule names was removed, or is kept from this person. */
	const lost = $derived(
		rule && written(stored).includes('#REF!') ? t('It names something gone, or kept from you.') : ''
	);
	const pieces = $derived(highlight(text, names));
	/** A picture and a button have no value to read, and what is on no map has no square. */
	const offered = $derived.by(() => {
		const placed = new Set(things.filter((x) => x.x !== undefined).map((x) => x.id));
		const has = ({ id, label }: Name) =>
			label === 'Mark' ||
			label === 'Place' ||
			placed.has(id.includes('!') ? id.split('!')[0] : thing.id);
		return names.filter((n) => n.kind !== 'image' && n.kind !== 'button' && (!n.given || has(n)));
	});
	const hints = $derived(asking ? suggest(text, caret, offered) : { from: 0, options: [] });
	/** The reader's word beside a built-in name, by how a formula writes that, or only its end. */
	const called = $derived(
		new Map(
			offered
				.filter((n) => n.shown)
				.flatMap((n) => [n, { label: n.label }].map((x) => [nameOf(x), n.shown]))
		)
	);
	const chosen = $derived(Math.min(at, hints.options.length - 1));

	function save() {
		typing = asking = false;
		let next: string;
		try {
			next = readTyped(text, things, thing.id, row, rule ? (part as Part) : 'formula');
		} catch (e) {
			if (!(e instanceof FormulaError)) throw e;
			problem = say("That can't be read: {why}.", { why: e.said });
			return;
		}
		problem = '';
		if (next !== stored) {
			if (rule) rule.write(next);
			else {
				const to = { id: thing.id, field: field.id, part: part as 'formula' };
				game.send({ t: 'formula', ...to, text: next });
			}
		}
		text = written(next);
	}

	async function take(option: string) {
		const { from } = hints;
		text = text.slice(0, from) + option + text.slice(caret);
		caret = from + option.length;
		asking = false;
		await tick();
		box.focus();
		box.setSelectionRange(caret, caret);
	}

	/** The pane scrolls, so a list that opens under the box could open out of sight. */
	function reveal(list: HTMLElement) {
		void hints.options.length;
		list.scrollIntoView({ block: 'nearest' });
		list.children[chosen]?.scrollIntoView({ block: 'nearest' });
	}

	function keys(e: KeyboardEvent) {
		if (e.isComposing) return;
		const { length } = hints.options;
		const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (length && step) at = (chosen + step + length) % length;
		else if (length && e.key === 'Tab' && !e.shiftKey) void take(hints.options[chosen]);
		else if (length && e.key === 'Escape') asking = false;
		else if (e.key === 'Escape') {
			problem = '';
			text = written(stored);
			box.blur();
		}
		// Shift or Alt with Enter breaks the line, as in Excel.
		else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) box.blur();
		else return;
		e.preventDefault();
	}
</script>

<!-- Named for no field, so that nobody else is told what is typed here. -->
<div class="formula" data-field="">
	<label for={uid} class:unnamed={rule?.unnamed}>{label}</label>
	<div class="box">
		<!-- The box's own letters are clear, over a coloured copy that also gives it its height. -->
		<pre aria-hidden="true">{#each pieces as p, i (i)}<span class="{p.paint} d{p.depth ?? ''}"
					>{p.text}</span
				>{/each}{' '}</pre>
		<textarea
			id={uid}
			bind:this={box}
			bind:value={text}
			rows="1"
			{placeholder}
			spellcheck="false"
			autocapitalize="off"
			autocomplete="off"
			aria-autocomplete="list"
			aria-controls={hints.options.length ? `${uid}-list` : undefined}
			aria-activedescendant={hints.options.length ? `${uid}-${chosen}` : undefined}
			aria-invalid={!!problem}
			aria-describedby="{uid}-why"
			onfocus={() => (typing = true)}
			onblur={save}
			oninput={() => {
				caret = box.selectionStart;
				asking = true;
				at = 0;
			}}
			onclick={() => (asking = false)}
			onkeydown={keys}></textarea>
		{#if hints.options.length}
			<div
				id="{uid}-list"
				class="hints"
				role="listbox"
				aria-label={t('Suggestions')}
				{@attach reveal}
			>
				{#each hints.options as option, i (option)}
					<!-- Pressed without taking the cursor out of the box, so that typing goes on. -->
					<button
						id="{uid}-{i}"
						type="button"
						role="option"
						tabindex="-1"
						aria-selected={i === chosen}
						onpointerdown={(e) => e.preventDefault()}
						onclick={() => take(option)}
					>
						{option}{#if called.has(option)}<small>{called.get(option)}</small>{/if}
					</button>
				{/each}
			</div>
		{/if}
	</div>
	<p id="{uid}-why" class="error" aria-live="polite">{told(problem) || wrong || lost}</p>
</div>

<style>
	.formula {
		/* A hue of each kind, drawn towards the look's own ink so that it can be read in all. */
		--fn: color-mix(in oklab, var(--ink) 35%, #9a4be0);
		--named: color-mix(in oklab, var(--ink) 35%, #1583e8);
		--number: color-mix(in oklab, var(--ink) 35%, #e07a00);
		--quote: color-mix(in oklab, var(--ink) 35%, #1fa04a);
		margin-top: 6px;
	}
	.formula:first-child {
		margin-top: 0;
	}
	label {
		color: var(--muted);
	}
	/* Under the first of several, whose name says what all are. */
	.unnamed {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.box {
		position: relative;
		display: grid;
	}
	/* Both lay their text out alike, or the cursor would drift off the colours. */
	pre,
	textarea {
		grid-area: 1 / 1;
		height: auto;
		min-height: var(--hit);
		max-height: none;
		margin: 0;
		padding: calc((var(--hit) - 1.4em) / 2 - 1px) 6px;
		border: 1px solid var(--hair);
		font: inherit;
		line-height: 1.4;
		letter-spacing: normal;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		tab-size: 2;
	}
	pre {
		border-color: transparent;
		border-radius: var(--corner);
		background: var(--paper);
		color: var(--ink);
	}
	textarea {
		overflow: hidden;
		background: none;
		color: transparent;
		caret-color: var(--red);
	}
	textarea:focus {
		border-color: var(--ink);
		background: none;
	}
	.fn {
		color: var(--fn);
	}
	.field {
		color: var(--named);
	}
	.num,
	.bool {
		color: var(--number);
	}
	.str {
		color: var(--quote);
	}
	.op {
		color: var(--muted);
	}
	/* A bracket and its pair are of one colour, and the next ones in of another. */
	.d0 {
		color: var(--named);
	}
	.d1 {
		color: var(--fn);
	}
	.d2 {
		color: var(--number);
	}
	.err {
		color: var(--red);
	}
	.unknown,
	.bad {
		color: var(--red);
		text-decoration: underline wavy 1px;
		text-underline-offset: 3px;
	}
	.hints {
		position: absolute;
		z-index: 2;
		top: calc(100% - 1px);
		left: 0;
		min-width: min(100%, 160px);
		max-width: 100%;
		/* Half a row at the end says that there is more. */
		max-height: calc(var(--hit) * 5.5);
		overflow: auto;
		padding: 4px 0;
		border: var(--edge);
		border-radius: var(--corner);
		background: var(--paper);
		box-shadow: 0 14px 30px -12px rgb(0 0 0 / 0.5);
	}
	.hints button {
		display: block;
		width: 100%;
		min-height: var(--hit);
		padding: 3px 10px;
		overflow-wrap: anywhere;
	}
	small {
		margin-left: 6px;
		opacity: 0.75;
	}
	.hints [aria-selected='true'] {
		background: var(--ink);
		color: var(--paper);
	}
	@media (hover: hover) {
		.hints button:hover {
			outline: 1px solid var(--ink);
			outline-offset: -1px;
		}
	}
	p {
		overflow-wrap: anywhere;
	}
	p:empty {
		display: none;
	}
</style>
