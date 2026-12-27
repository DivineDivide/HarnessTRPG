<script lang="ts">
	import { plainName } from 'engine/markdown';
	import { getContext } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { valueOf } from '../../../worker/fields';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Pager from '../Pager.svelte';
	import Shown from '../Shown.svelte';
	import { Typed } from '../typed.svelte';
	import TypedInput from '../TypedInput.svelte';
	import { tablesFor } from './lists';
	import Markdown from './Markdown.svelte';
	import { Pages } from './pages.svelte';

	let { game, thing, field, id, bare = false }: ValueProps = $props();
	const now = $derived(valueOf(field) as string);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => now
	);
	/** What a Move rolls is shown as typed: Markdown would take the *s of 2d6*3+1d4*2. */
	const dice = $derived(thing.kind === 'move' && field.label.toLowerCase() === 'dice');
	const name = $derived(plainName(field.label));
	const tables = $derived(tablesFor(() => game.tables, thing.id));
	/** In a box on a sheet it flips pages. Elsewhere it is as tall as it is. */
	const boxed = getContext<boolean>('boxed');
	const pages = new Pages();
	let writing = $state(false);

	const atEnd: Attachment<HTMLTextAreaElement> = (el) => {
		el.focus();
		el.setSelectionRange(el.value.length, el.value.length);
	};

	function press(e: MouseEvent) {
		// The path, since what was pressed in a list is gone from the page once it is picked.
		const own = e.composedPath().some((el) => el instanceof Element && el.matches('a, .pick'));
		// Letters just marked to copy are not a press.
		if (!own && getSelection()?.isCollapsed !== false) writing = true;
	}

	function key(e: KeyboardEvent) {
		pages.keys(e);
		if (e.target !== e.currentTarget || e.key !== 'Enter') return;
		e.preventDefault();
		writing = true;
	}

	function pick(text: string) {
		typed.send(text);
		typed.draft = text;
	}
</script>

{#snippet written(text: string, change?: (text: string) => void)}
	<div class="flow" {@attach boxed && pages.on}><Markdown {text} {tables} {change} /></div>
{/snippet}

{#if dice && thing.edit}
	<TypedInput {typed} {id} />
{:else if dice}
	<Shown {id} text={now} />
{:else if !thing.edit}
	<div {id} class="value" class:page={bare}>{@render written(now)}</div>
	{@render pager()}
{:else if writing}
	<textarea
		{id}
		class:page={bare}
		aria-label={name}
		bind:value={typed.draft}
		{@attach atEnd}
		onfocus={() => {
			typed.begin();
			// Left and entered again at once, as ⌘S does, it goes on being written.
			writing = true;
		}}
		onblur={() => {
			typed.commit();
			writing = false;
		}}
		onkeydown={(e) => {
			const done = e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey));
			if (done) e.currentTarget.blur();
		}}></textarea>
{:else}
	<div
		{id}
		class="value write"
		class:page={bare}
		role="textbox"
		aria-multiline="true"
		aria-label={name}
		tabindex="0"
		data-tip={t(
			'Press to write. **bold**, *slanted*, - for a list, {fire|frost} or {Weapons} for a choice.'
		)}
		onclick={press}
		onkeydown={key}
	>
		{#if typed.draft}
			{@render written(typed.draft, pick)}
		{:else}
			<span class="muted">{t('Write here')}</span>
		{/if}
	</div>
	{@render pager()}
{/if}

{#snippet pager()}
	{#if pages.count > 1}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="foot" onkeydown={pages.keys}>
			<Pager label={name} at={pages.at} count={pages.count} flip={pages.flip} />
		</div>
	{/if}
{/snippet}

<style>
	.value,
	textarea {
		flex: 4 1 0;
		min-height: var(--hit);
		padding: calc((var(--hit) - 1lh) / 2) 6px;
	}
	.flow:global([data-paged]) {
		height: var(--room);
		columns: 1;
		column-gap: var(--gap);
		column-fill: auto;
		overflow: hidden;
	}
	/* What scrolls by itself is never broken, so its end would be cut off. */
	.flow:global([data-paged] pre) {
		overflow: visible;
		white-space: pre-wrap;
	}
	.foot {
		flex: 0 0 100%;
		height: 28px;
		overflow: hidden;
	}
	.write {
		border-bottom: 1px solid var(--hair);
		cursor: text;
	}
	@media (hover: hover) {
		.write:hover {
			background: var(--soft);
		}
	}
	.page {
		padding: 0;
		border: 0;
		background: none;
		box-shadow: none;
		font-size: 17px;
		line-height: 1.5;
	}
	textarea.page {
		min-height: 6lh;
	}
</style>
