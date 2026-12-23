import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage, ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';
import { Tokens } from './tokens.svelte';

const thing = (id: string, more: Partial<ViewThing>): ViewThing => ({
	id,
	kind: 'item',
	name: id,
	inside: true,
	fields: [],
	edit: true,
	take: true,
	use: false,
	...more
});

/** A page with a 12 × 8 scene that holds a king at 3,4. */
function page() {
	const things = new Map<string, ViewThing>();
	const put = (x: number, y: number) => things.set('king', thing('king', { parent: 'hall', x, y }));
	things.set('hall', thing('hall', { kind: 'scene' }));
	put(3, 4);
	const sent: object[] = [];
	const conn = { unsent: 0, live: (m: object) => sent.push(m) };
	const game = {
		things,
		conn,
		together: { others: [{}] },
		send: (m: object) => {
			conn.unsent++;
			sent.push(m);
		}
	};
	const tokens = new Tokens(game as unknown as Game);
	const drag = (x?: number, y?: number, by = 'bob') =>
		tokens.hears({ t: 'live', by, m: { live: 'drag', id: 'king', x, y } });
	const answer = () => {
		conn.unsent = 0;
		tokens.hears({ t: 'ack', mid: '1' } as ServerMessage);
	};
	const king = () => things.get('king')!;
	return { tokens, sent, put, drag, answer, king, at: () => tokens.at(king()) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('a token in someone else’s hand', () => {
	it('is drawn where they hold it, and goes back when they let go', () => {
		const { drag, at } = page();
		drag(5.5, 2);
		expect(at()).toMatchObject({ x: 5.5, y: 2, by: 'bob' });
		drag(undefined, undefined, 'carol');
		expect(at()).toMatchObject({ by: 'bob' });
		drag();
		expect(at()).toEqual({ x: 3, y: 4, back: true });
		vi.runAllTimers();
		expect(at()).toEqual({ x: 3, y: 4 });
	});

	it('stands where it was dropped, and never goes back first', () => {
		const { put, drag, at } = page();
		drag(6.9, 4.2);
		put(7, 4);
		expect(at()).toEqual({ x: 7, y: 4 });
		drag();
		expect(at()).toEqual({ x: 7, y: 4 });
	});

	it('leaves no ghost of someone who is cut off, or says nothing for long', () => {
		const { tokens, drag, at } = page();
		drag(5, 5);
		tokens.hears({ t: 'online', online: ['bob', 'alice'] });
		expect(at()).toMatchObject({ by: 'bob' });
		tokens.hears({ t: 'online', online: ['alice'] });
		expect(at()).not.toHaveProperty('by');
		vi.runAllTimers();
		drag(5, 5);
		vi.advanceTimersByTime(10_500);
		expect(at()).toEqual({ x: 3, y: 4 });
	});
});

describe('a token in this person’s hand', () => {
	it('is shown to the others at most ten times a second, and let go once', () => {
		const { tokens, sent, king } = page();
		for (let ms = 0; ms < 1000; ms += 10) {
			tokens.drag(king(), { x: ms / 100, y: 1 });
			vi.advanceTimersByTime(10);
		}
		expect(sent.length).toBeGreaterThan(5);
		expect(sent.length).toBeLessThanOrEqual(11);
		const before = sent.length;
		vi.advanceTimersByTime(5000);
		expect(sent.length).toBeLessThanOrEqual(before + 1);
		tokens.release();
		tokens.release();
		expect(sent.filter((m) => !('x' in m))).toEqual([{ live: 'drag', id: 'king' }]);
	});

	it('walks by the arrow keys at once, and is one move when the key is up', () => {
		const { tokens, sent, king, put, answer, at } = page();
		for (let i = 0; i < 4; i++) tokens.step(king(), 0, 1);
		expect(at()).toEqual({ x: 3, y: 7 });
		expect(sent).toEqual([]);
		tokens.stand(king());
		tokens.stand(king());
		expect(sent).toEqual([{ t: 'move', id: 'king', to: 'hall', x: 3, y: 7 }]);
		// The next press comes before the answer, and starts from where it stands here.
		tokens.step(king(), 1, 0);
		tokens.stand(king());
		expect(sent.at(-1)).toMatchObject({ x: 4, y: 7 });
		put(4, 7);
		answer();
		expect(at()).toEqual({ x: 4, y: 7 });
	});

	it('goes back when the room refuses', () => {
		const { tokens, king, answer, at } = page();
		tokens.put(king(), { x: 9, y: 0 });
		expect(at()).toEqual({ x: 9, y: 0 });
		answer();
		expect(at()).toEqual({ x: 3, y: 4 });
	});
});
