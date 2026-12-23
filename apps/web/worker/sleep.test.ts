import { describe, expect, it } from 'vitest';
import { bindings, Page, room, start, wait, watch } from './testing/pages';

start();

describe('a quiet room', () => {
	it('tells the lobby who came, sleeps with them connected, and wakes to a press, not a ping', async () => {
		const name = await room();
		const pages = await Promise.all(['gina', 'alice', 'bob'].map((p) => Page.open(name, p)));
		const [gina, , bob] = pages;
		await gina.until(() => gina.online.length === 3);
		await gina.hit('Bob', '-4');
		expect((await watch(name)).woke).toBe(1);
		const { ACCOUNTS: db } = await bindings();
		const here = db.prepare('SELECT count(*) AS n FROM member WHERE room = ? AND here').bind(name);
		for (let i = 0; (await here.first('n')) !== 3; i++) {
			if (i > 100) throw new Error('the lobby never heard');
			await wait(10);
		}
		// Cloudflare puts a room to sleep after ten quiet seconds, if nothing in it is waiting.
		await wait(4000);
		gina.ping();
		await wait(4000);
		gina.ping();
		await wait(4000);
		expect(gina.pongs, 'a ping went unanswered').toBe(2);
		await gina.hit('Bob', '-4');
		expect((await watch(name)).woke, 'the room never slept').toBe(2);
		await bob.until(() => bob.hp('Bob') === 3);
		bob.close();
		await gina.until(() => gina.online.length === 2);
	}, 30_000);
});
