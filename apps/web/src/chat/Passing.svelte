<script lang="ts">
	import type { Line } from '../connection.svelte';
	import type { Game } from '../game.svelte';
	import Roll from './Roll.svelte';
	import { sentence } from './sentence';
	import Speaker from './Speaker.svelte';

	/** A roll that crosses the playground while the chat is out of sight. */
	let { game, line }: { game: Game; line: Line } = $props();
</script>

<div class="passing">
	<span class="heard" role="status">{sentence(line)}</span>
	<div class="drawn" aria-hidden="true">
		<Speaker {game} {line} />
		<div class="roll"><Roll {game} {line} still /></div>
	</div>
</div>

<style>
	.passing {
		position: absolute;
		z-index: 2147483647;
		bottom: 16px;
		left: 50%;
		width: 290px;
		max-width: calc(100% - 24px);
		padding: 10px 12px;
		border: var(--edge);
		background: var(--paper);
		box-shadow: var(--front-shadow);
		transform: translateX(-50%);
		pointer-events: none;
		animation: fade 6s forwards;
	}
	.drawn {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr);
		gap: 2px 9px;
	}
	.roll {
		grid-column: 2;
	}
	.heard {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	@keyframes fade {
		80% {
			opacity: 1;
		}
		100% {
			visibility: hidden;
			opacity: 0;
		}
	}
</style>
