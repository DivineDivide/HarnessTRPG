<script lang="ts">
	import { say } from '../worker/say';
	import type { Game } from './game.svelte';
	import { nothingOpen, shortcut, written, type Shortcut } from './shortcuts.svelte';
	import { t } from './text';
	import { thingKeys } from './thingkeys';

	/** What the keyboard does with the selected thing, whichever panes are open. */
	let { game }: { game: Game } = $props();

	const desk = $derived(game.desk);
	const thing = $derived(game.selected);
	const holder = $derived(game.things.get(thing?.parent ?? ''));
	/** The notice that asked once more, and for what. */
	let asked = { id: '', n: 0 };

	function rename(id: string) {
		desk.right = true;
		desk.chat = false;
		game.made = id;
	}

	/** One that holds others asks first: together they can be too big to take back. */
	function remove(id: string, name: string) {
		const sure = asked.id === id && asked.n === game.notice?.n;
		if (game.holds(id).length && !sure) {
			const keys = written('delete');
			game.tell(
				say('Press {keys} again to remove {thing} and all it holds.', { keys, thing: name })
			);
			asked = { id, n: game.notice!.n };
			return;
		}
		game.send({ t: 'remove', id });
		if (!sure)
			game.tell(
				say('Removed {thing}. {keys} brings it back.', { thing: name, keys: written('mod+z') })
			);
	}

	/** Whoever is in a field may mean to clear that. */
	const outside = () => nothingOpen() && !document.activeElement?.closest('[data-field]');

	$effect(() => {
		if (game.onFields || !thing) return;
		const { id, name, edit, parent } = thing;
		const keys: Shortcut[] = thingKeys(thing, holder, game.me.id).map(({ send, ...key }) => ({
			...key,
			run: () => game.send(send)
		}));
		if (edit) {
			keys.push({ keys: 'r', does: t('Rename it'), run: () => rename(id) });
			keys.push({ keys: 'f2', run: () => rename(id) });
		}
		if (edit && parent) {
			const gone = { run: () => remove(id, name), when: outside };
			keys.push({ keys: 'delete', does: t('Remove it'), ...gone }, { keys: 'backspace', ...gone });
		}
		const ends = keys.map((key) => shortcut({ when: nothingOpen, once: true, ...key }));
		return () => ends.forEach((end) => end());
	});
</script>
