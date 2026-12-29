<script lang="ts">
	import { say } from '../worker/say';
	import { pastesInto } from './copying';
	import type { Game } from './game.svelte';
	import { shortcut, written } from './shortcuts.svelte';
	import { t } from './text';

	/** ⌘C and ⌘V for the selected thing, with all it holds. */
	let { game }: { game: Game } = $props();

	const desk = $derived(game.desk);
	const selected = $derived(game.selected);
	/** On a sheet being arranged, these keys are for its fields. */
	const fields = $derived(!!desk.arranging && desk.top?.id === desk.arranging);
	let copied = $state('');

	function copy() {
		const thing = selected!;
		if (!thing.edit) return game.tell(say("{thing} isn't yours to change.", { thing: thing.name }));
		copied = thing.id;
		game.tell(
			say('Copied {thing}. {keys} pastes it into what is selected.', {
				thing: thing.name,
				keys: written('mod+v')
			})
		);
	}

	function paste() {
		const thing = game.things.get(copied);
		if (!thing) return game.tell(say('What was copied is gone.'));
		const to = pastesInto(selected!, thing.kind);
		game.send({ t: 'copy', id: thing.id, to });
		delete desk.folded[to];
	}

	$effect(() => {
		if (fields || !selected?.parent) return;
		return shortcut({
			keys: 'mod+c',
			does: t('Copy what is selected'),
			once: true,
			run: copy,
			when: () => !getSelection()?.toString()
		});
	});
	$effect(() => {
		if (fields || !copied) return;
		return shortcut({
			keys: 'mod+v',
			does: t('Paste the copy'),
			once: true,
			run: paste,
			// A picture's place takes a picture from the clipboard.
			when: () => !document.activeElement?.matches('[data-pastes]')
		});
	});
</script>
