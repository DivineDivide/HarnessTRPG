<script lang="ts">
	import type { ViewThing } from '../../worker/protocol';
	import { say } from '../../worker/say';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { t } from '../text';
	import { copySheet } from './picture';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	let doing = $state<'' | 'drawing' | 'copied'>('');

	async function copy() {
		doing = 'drawing';
		try {
			const done = await copySheet(game, thing);
			doing = done === 'copied' ? 'copied' : '';
			if (done === 'saved')
				game.tell(say('Saved as a file: this browser lets no page copy a picture.'));
			else setTimeout(() => (doing = ''), 1500);
		} catch (e) {
			console.error(e);
			doing = '';
			game.tell(say('{thing} could not be drawn.', { thing: thing.name }));
		}
	}
</script>

<button class="btn" disabled={doing === 'drawing'} onclick={copy}>
	<Icon name="scene" />{doing === 'drawing'
		? t('Drawing…')
		: doing
			? t('Copied')
			: t('Copy as picture')}
</button>
