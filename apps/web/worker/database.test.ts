import { describe, expect, it } from 'vitest';
import { migrate, STEPS } from './database';
import { bindings, start } from './testing/pages';

start();

describe('the database', () => {
	it('is made by whoever comes first, two at once too', async () => {
		const { ACCOUNTS: db } = await bindings();
		await Promise.all([migrate(db), migrate(db), migrate(db)]);
		await db.prepare("INSERT INTO person (id, name) VALUES ('old', 'Old')").run();
		await migrate(db);
		expect(await db.prepare('SELECT name FROM person').first('name')).toBe('Old');
	});

	it('takes the next change with what it already holds, and never half of one', async () => {
		const { ACCOUNTS: db } = await bindings();
		const next = [...STEPS, ['ALTER TABLE person ADD COLUMN seen INTEGER', 'nonsense']];
		await expect(migrate(db, next)).rejects.toThrow();
		next[STEPS.length][1] = 'UPDATE person SET seen = 7';
		await Promise.all([migrate(db, next), migrate(db, next)]);
		expect(await db.prepare('SELECT * FROM person').first()).toMatchObject({
			name: 'Old',
			seen: 7
		});
		// The Worker before that change may still be answering.
		await migrate(db);
		await db.prepare("INSERT INTO person (id, name) VALUES ('new', 'New')").run();
	});

	it('signs out and forgets whoever came without an account, and nobody else', async () => {
		const { ACCOUNTS: db } = await bindings();
		const [first, noGuests] = STEPS;
		const before = [
			first.find((sql) => sql.startsWith('CREATE TABLE trial'))!,
			"INSERT INTO person (id, google, name) VALUES ('g', NULL, 'Guest'), ('bob', 'hash', 'Bob')",
			"INSERT INTO session (hash, person, ends) VALUES ('a', 'g', 9), ('b', 'bob', 9)"
		];
		await db.batch([...before, ...noGuests].map((sql) => db.prepare(sql)));
		const all = async (sql: string) => (await db.prepare(sql).all()).results;
		expect(await all('SELECT id FROM person')).toEqual([{ id: 'bob' }]);
		expect(await all('SELECT person FROM session')).toEqual([{ person: 'bob' }]);
	});
});
