<script lang="ts">
	import type { Game } from '../game.svelte';
	import { press, shortcut, written } from '../shortcuts.svelte';
	import { t } from '../text';
	import Pick from './Pick.svelte';
	import type { Taking } from './taking.svelte';

	/** ⌘S and ⌘O, which do what the buttons for files do and work wherever the cursor is. */
	let {
		taking,
		pick,
		busy = false,
		game
	}: {
		taking: Taking;
		pick: (files: File[]) => void;
		busy?: boolean;
		/** The room to export. The lobby has none. */
		game?: Game;
	} = $props();

	let picker: Pick;

	function open() {
		if (!busy && !taking.reading && !taking.bag) picker.open();
	}

	/**
	 * A box sends its words when the cursor leaves it, as it does for a button. Here it comes back
	 * to the same letter, so that whoever goes on typing types no other shortcut.
	 */
	function settle() {
		const box = document.activeElement;
		if (!(box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement)) return;
		const { selectionStart: from, selectionEnd: to } = box;
		box.blur();
		box.focus({ preventScroll: true });
		box.setSelectionRange(from, to);
	}

	$effect(() =>
		shortcut({
			keys: 'mod+o',
			does: game ? t('Add a file') : t('Open a file'),
			typing: true,
			once: true,
			run: open
		})
	);
	$effect(() => {
		if (!game) return;
		return shortcut({
			keys: 'mod+s',
			does: t('Export file'),
			typing: true,
			once: true,
			run: () => {
				settle();
				game.ask({ t: 'export' });
			}
		});
	});

	/** What a Mac holds for a shortcut is ⌘. There, Ctrl with these letters is the text box's. */
	const MOD = written('mod+s').startsWith('⌘') ? 'metaKey' : 'ctrlKey';

	/** Heard first, since a dialog keeps its keys from the page and the browser would take them. */
	function keydown(e: KeyboardEvent) {
		if (!e[MOD] || e.shiftKey || e.altKey || !/^[so]$/i.test(e.key)) return;
		press(e);
		// Also where neither does anything, such as ⌘S in the lobby.
		e.preventDefault();
	}
</script>

<svelte:window onkeydowncapture={keydown} />
<Pick bind:this={picker} {pick} />
