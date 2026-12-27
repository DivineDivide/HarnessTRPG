<script lang="ts">
	import { characterOf, inTree, isOpen, walk } from './characters';
	import type { Win } from './desk.svelte';
	import type { Game } from './game.svelte';
	import { shortcut } from './shortcuts.svelte';
	import { t } from './text';

	/** ] and [ open the next character and the one before, in the tree's order. */
	let { game }: { game: Game } = $props();

	const desk = $derived(game.desk);
	const room = $derived(game.things.get(game.conn.view?.room ?? ''));
	const things = $derived(room ? inTree(room, (id) => game.holds(id)) : []);
	const several = $derived(things.filter(isOpen).length > 1);
	/** The windows these keys opened. One closed and opened again by hand is another window. */
	const opened = new WeakSet<Win>();

	/**
	 * The window in front; of two as high, the later. The desk also keeps those of things that are
	 * gone, which don't show.
	 */
	const front = () =>
		desk.wins
			.filter((w) => game.things.has(w.id))
			.sort((a, b) => a.z - b.z)
			.at(-1);

	function go(way: 'next' | 'back') {
		const win = front();
		const shown = win && game.things.get(win.id);
		const left = shown?.kind === 'character' ? shown : undefined;
		const from = left ?? characterOf(game.selected, (id) => game.things.get(id)) ?? room;
		const to = from && walk(things, from, way);
		if (!to) return;
		// Closed first, so that the next one opens in its place.
		if (left && win && opened.has(win)) desk.close(win.id);
		const there = desk.win(to.id);
		game.open(to.id);
		if (!there) opened.add(desk.win(to.id)!);
	}

	$effect(() => {
		if (!several) return;
		const offs = [
			shortcut({ keys: ']', does: t('Next character'), once: true, run: () => go('next') }),
			shortcut({ keys: '[', does: t('Previous character'), once: true, run: () => go('back') })
		];
		return () => offs.forEach((off) => off());
	});
</script>
