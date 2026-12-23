import type { Game } from '../game.svelte';

/** A value as a press has just left it, until the room has answered. */
export class Soon<T> {
	private pressed = $state.raw<{ value: T } | null>(null);

	/** Made while its component is. */
	constructor(
		game: () => Game,
		private readonly now: () => T
	) {
		$effect.pre(() => {
			if (!game().conn.unsent) this.pressed = null;
		});
	}

	get value(): T {
		return this.pressed ? this.pressed.value : this.now();
	}

	/** Called once the press is sent. */
	show(value: T): void {
		this.pressed = { value };
	}
}
