<script lang="ts">
	import type { Words } from '../../worker/say';
	import type { Game } from '../game.svelte';
	import Icon from '../Icon.svelte';
	import { rowOf } from './lines';
	import Told from './Told.svelte';

	let { game, words, still }: { game: Game; words: Words; still?: boolean } = $props();
	const row = $derived(rowOf(words));
</script>

<div class="action">
	<Icon name={row.sign} />
	<div><Told {game} words={row.words} {still} /></div>
</div>

<style>
	.action {
		display: flex;
		gap: 7px;
		padding: 3px 0;
		font-size: 0.95em;
	}
	.action > :global(svg) {
		width: 14px;
		height: 14px;
		margin-top: 0.2em;
		color: var(--muted);
	}
	div > div {
		flex: 1;
		min-width: 0;
	}
	@media (pointer: coarse) {
		.action {
			padding: 7px 0;
		}
	}
</style>
