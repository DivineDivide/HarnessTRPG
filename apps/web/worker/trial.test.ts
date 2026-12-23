import { beforeAll, describe, expect, it } from 'vitest';
import { CAPS, DAY } from './caps';
import { database } from './database';
import { read } from './say';
import { bindings, start } from './testing/pages';
import { book, home, vouched } from './trial';

start();

const SECRET = 'a secret of the site';
const NOON = Date.UTC(2026, 0, 1, 12);
let db: D1Database;
beforeAll(async () => {
	db = await database(await bindings());
});
const ask = async (address: string, now = NOON) => {
	const no = await book(db, address, SECRET, now);
	return no && read(no);
};

describe('rooms to try', () => {
	it('are three a day for one address, and thirty for the site', async () => {
		const three = await Promise.all([1, 2, 3, 4, 5].map(() => ask('192.0.2.1')));
		expect(three.filter((no) => !no)).toHaveLength(CAPS.trialsEach);
		expect(await ask('192.0.2.1')).toBe('You have tried 3 rooms today. Sign in to keep one.');
		for (let i = 0; i < 27; i++) expect(await ask(`192.0.2.${10 + i}`)).toBeUndefined();
		expect(await ask('192.0.2.99')).toContain('All of today’s rooms');
		expect(await ask('192.0.2.1', NOON + DAY)).toBeUndefined();
	});

	it('keep no address, and nothing at all of the day before', async () => {
		await ask('192.0.2.1', NOON + DAY);
		await ask('192.0.2.1', NOON + 2 * DAY);
		const { results } = await db.prepare('SELECT * FROM trial').all();
		expect(results).toEqual([{ day: '2026-01-03', who: expect.stringMatching(/^\S{44}$/), n: 1 }]);
	});

	it('count a home’s many addresses as one', () => {
		expect(home('192.0.2.1')).toBe('192.0.2.1');
		const one = home('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
		expect(home('2001:0DB8:1:2::1')).toBe(one);
		expect(home('2001:db8:1:3::1')).not.toBe(one);
		expect(home('2001:db8::1')).toBe('2001:db8:0:0');
		expect(home('::1')).toBe('0:0:0:0');
	});

	it('need a token', async () => {
		for (const none of [undefined, '', 7, {}]) expect(await vouched(none, SECRET)).toBe(false);
	});
});
