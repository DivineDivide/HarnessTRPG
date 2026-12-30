<script lang="ts">
	import { say } from '../worker/say';
	import { pastesInto } from './copying';
	import type { Game } from './game.svelte';
	import { shortcut, written } from './shortcuts.svelte';
	import { t } from './text';

	/** ⌘C, ⌘X and ⌘V for the selected thing, with all it holds. */
	let { game }: { game: Game } = $props();

	const desk = $derived(game.desk);
	const selected = $derived(game.selected);
	let copied = $state('');
	/** It was cut, so it moves to where it is pasted. */
	let moves = $state(false);

	function copy() {
		const thing = selected!;
		if (!thing.edit) return game.tell(say("{thing} isn't yours to change.", { thing: thing.name }));
		copied = thing.id;
		moves = false;
		game.tell(
			say('Copied {thing}. {keys} pastes it into what is selected.', {
				thing: thing.name,
				keys: written('mod+v')
			})
		);
	}

	function cut() {
		const thing = selected!;
		if (!thing.take) return game.tell(say("{thing} isn't yours to move.", { thing: thing.name }));
		copied = thing.id;
		moves = true;
		game.tell(
			say('Cut {thing}. {keys} moves it into what is selected.', {
				thing: thing.name,
				keys: written('mod+v')
			})
		);
	}

	function paste() {
		const thing = game.things.get(copied);
		if (!thing) return game.tell(say('What was copied is gone.'));
		const to = pastesInto(selected!, thing.kind);
		game.send({ t: moves ? 'move' : 'copy', id: thing.id, to });
		if (moves) copied = '';
		delete desk.folded[to];
	}

	const unmarked = () => !getSelection()?.toString();
	$effect(() => {
		if (game.onFields || !selected?.parent) return;
		const ends = [
			shortcut({
				keys: 'mod+c',
				does: t('Copy what is selected'),
				once: true,
				run: copy,
				when: unmarked
			}),
			shortcut({
				keys: 'mod+x',
				does: t('Cut what is selected'),
				once: true,
				run: cut,
				when: unmarked
			})
		];
		return () => ends.forEach((end) => end());
	});
	$effect(() => {
		if (game.onFields || !copied) return;
		return shortcut({
			keys: 'mod+v',
			does: moves ? t('Move it here') : t('Paste the copy'),
			once: true,
			run: paste,
			// A picture's place takes a picture from the clipboard.
			when: () => !document.activeElement?.matches('[data-pastes]')
		});
	});
</script>
