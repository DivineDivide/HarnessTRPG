import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ViewField, ViewThing } from '../../worker/protocol';
import { Game } from '../game.svelte';
import { Typed, willBe } from './typed.svelte';

describe('a number just typed', () => {
	it('shows what it will be before the room answers', () => {
		expect(willBe('-2', '7')).toBe('5');
		expect(willBe('+3', '5')).toBe('8');
		expect(willBe('9/12', '5')).toBe('9');
		expect(willBe('4', '5')).toBe('4');
	});

	it('leaves what is no number, for the room to refuse', () => {
		expect(willBe('lots', '7')).toBe('lots');
		expect(willBe('9'.repeat(400), '7')).toBe('9'.repeat(400));
	});
});

describe('presses of + and −', () => {
	let sent: { t: string; text?: string }[];
	let game: Game;
	const counter = (id: string) =>
		new Typed(
			() => ({ game, thing: { id: 'edith' } as ViewThing, field: { id } as ViewField }),
			() => '0'
		);

	beforeEach(() => {
		vi.useFakeTimers();
		sent = [];
		class Socket {
			send = (m: string) => m !== 'ping' && sent.push(JSON.parse(m));
			close() {}
		}
		vi.stubGlobal('WebSocket', Socket);
		vi.stubGlobal('location', { protocol: 'http:', host: 'x', search: '' });
		vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} });
		vi.stubGlobal('addEventListener', () => {});
		vi.stubGlobal('removeEventListener', () => {});
		vi.stubGlobal('innerWidth', 1360);
		game = new Game('room', 'alice');
		game.conn.status = 'open';
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('go as one change', () => {
		const bonus = counter('bonus');
		bonus.step(1);
		bonus.step(1);
		expect(sent).toEqual([]);
		vi.runOnlyPendingTimers();
		expect(sent).toMatchObject([{ t: 'field', text: '+2' }]);
	});

	it('go before a roll that is asked for right after them, once', () => {
		counter('bonus').step(1);
		counter('luck').step(-1);
		game.ask({ t: 'press', id: 'edith' });
		vi.advanceTimersByTime(5000);
		expect(sent).toMatchObject([
			{ t: 'field', field: 'bonus', text: '+1' },
			{ t: 'field', field: 'luck', text: '-1' },
			{ t: 'press' }
		]);
	});
});
