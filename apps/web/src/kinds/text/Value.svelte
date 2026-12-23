<script lang="ts">
	import { plainName } from 'engine/markdown';
	import type { Attachment } from 'svelte/attachments';
	import { valueOf } from '../../../worker/fields';
	import { t } from '../../text';
	import type { ValueProps } from '..';
	import Shown from '../Shown.svelte';
	import { Typed } from '../typed.svelte';
	import TypedInput from '../TypedInput.svelte';
	import Markdown from './Markdown.svelte';

	let { game, thing, field, id, bare = false }: ValueProps = $props();
	const now = $derived(valueOf(field) as string);
	const typed = new Typed(
		() => ({ game, thing, field }),
		() => now
	);
	/** What a Move rolls is shown as typed: Markdown would take the *s of 2d6*3+1d4*2. */
	const dice = $derived(thing.kind === 'move' && field.label.toLowerCase() === 'dice');
	const name = $derived(plainName(field.label));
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
		if (e.target !== e.currentTarget || e.key !== 'Enter') return;
		e.preventDefault();
		writing = true;
	}

	function pick(text: string) {
		typed.send(text);
		typed.draft = text;
	}
</script>

{#if dice && thing.edit}
	<TypedInput {typed} {id} />
{:else if dice}
	<Shown {id} text={now} />
{:else if !thing.edit}
	<div {id} class="value" class:page={bare}><Markdown text={now} /></div>
{:else if writing}
	<textarea
		{id}
		class:page={bare}
		aria-label={name}
		bind:value={typed.draft}
		{@attach atEnd}
		onfocus={typed.begin}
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
		data-tip={t('Press to write. **bold**, *slanted*, - for a list, {fire|frost} for a choice.')}
		onclick={press}
		onkeydown={key}
	>
		{#if typed.draft}
			<Markdown text={typed.draft} change={pick} />
		{:else}
			<span class="muted">{t('Write here')}</span>
		{/if}
	</div>
{/if}

<style>
	.value,
	textarea {
		flex: 4 1 0;
		min-height: var(--hit);
		padding: calc((var(--hit) - 1lh) / 2) 6px;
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
