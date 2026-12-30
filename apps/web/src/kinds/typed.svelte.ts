import { untrack } from 'svelte';
import { readNumber } from '../../worker/kinds/typed';
import type { ViewField, ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';

/** Presses of − and + this close together are sent, and logged, as one change. */
const STEP_MS = 600;

/** What a typed number will make of the one shown, so that -2 doesn't stand there as minus two. */
export function willBe(text: string, shown: string): string {
	try {
		return String(readNumber(text, Number(shown))?.n ?? text);
	} catch {
		return text;
	}
}

/** A value typed in a box: what is being typed stays until it is sent, whoever else types. */
export class Typed {
	draft = $state('');
	private before = '';
	private typing = false;
	private steps = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;

	/** Made while its component is; `now` is the value as text. */
	constructor(
		private readonly of: () => { game: Game; thing: ViewThing; field: ViewField },
		private readonly now: () => string,
		/** The value to show until the room answers. */
		private readonly soon: (text: string, shown: string) => string = (text) => text,
		/** The message that carries the text. */
		private readonly as: 'field' | 'renameField' | 'boxes' | 'choices' | 'tag' = 'field'
	) {
		$effect.pre(() => {
			void of().game.conn.answers;
			const text = now();
			untrack(() => {
				if (!this.typing && !this.steps) this.draft = text;
			});
		});
		$effect(() => () => this.sendSteps());
	}

	send(text: string): void {
		const { game, thing, field } = this.of();
		game.send({ t: this.as, id: thing.id, field: field.id, text });
	}

	readonly begin = () => {
		this.sendSteps();
		this.typing = true;
		this.before = this.draft;
	};

	readonly commit = () => {
		this.typing = false;
		if (this.draft === this.before) {
			// While the room is away, what stands here is already newer than what it last said.
			if (!this.of().game.conn.unsent) this.draft = this.now();
			return;
		}
		this.send(this.draft);
		this.draft = this.soon(this.draft, this.before);
	};

	/** Leaves it as it was before `begin`. */
	readonly cancel = () => {
		this.draft = this.before;
		this.commit();
	};

	/** One press of − or +. */
	step(by: number): void {
		this.steps += by;
		this.draft = String(Number(this.draft) + by);
		clearTimeout(this.timer);
		this.timer = setTimeout(this.sendSteps, STEP_MS);
		this.of().game.gathering.add(this.sendSteps);
	}

	private readonly sendSteps = () => {
		if (!this.timer) return;
		clearTimeout(this.timer);
		this.timer = undefined;
		this.of().game.gathering.delete(this.sendSteps);
		if (this.steps) this.send(this.steps > 0 ? `+${this.steps}` : String(this.steps));
		this.steps = 0;
	};
}
