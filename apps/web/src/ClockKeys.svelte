<script lang="ts">
	import type { Game } from './game.svelte';
	import { firstClock, turn } from './kinds/clock/turn';
	import { shortcut } from './shortcuts.svelte';
	import { fieldName, t } from './text';

	/** N and B turn the first clock this person may press, whichever panes are open. */
	let { game }: { game: Game } = $props();

	const at = $derived(firstClock(game));
	const clock = $derived(at && fieldName(at.field));
	const press = (to: 'next' | 'back') => at && turn(game, at.thing, at.field, to);

	$effect(() => {
		if (!clock) return;
		const offs = [
			shortcut({
				keys: 'n',
				does: t('{clock}: Next', { clock }),
				once: true,
				run: () => press('next')
			}),
			shortcut({
				keys: 'b',
				does: t('{clock}: Back', { clock }),
				once: true,
				run: () => press('back')
			})
		];
		return () => offs.forEach((off) => off());
	});
</script>
