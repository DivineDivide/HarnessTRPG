import type { ListedRoom } from 'engine/rooms';
import { beforeAll, describe, expect, it } from 'vitest';
import millCreek from '../../../systems/mill-creek.json';
import { CAPS, DAY } from './caps';
import { database } from './database';
import { bury, forget, keepCopy, listRooms, reserve, take } from './lobby';
import { read } from './say';
import { bindings, Page, ring, room, start, status, wait, watch } from './testing/pages';

start();

let env: Env;
let db: D1Database;
beforeAll(async () => {
	env = await bindings();
	db = await database(env);
});

const at = (name: string) => env.ROOMS.get(env.ROOMS.idFromName(name));
const why = ({ error }: { error?: Parameters<typeof read>[0] }) => error && read(error);
const listed = async (person: string, id: string) =>
	(await listRooms(db, person)).find((r) => r.id === id);
/** Waits for the lobby to hear of something, as it does a moment after the room did it. */
async function until(person: string, id: string, ok: (r: ListedRoom | undefined) => boolean) {
	for (let i = 0; i < 200; i++) {
		const r = await listed(person, id);
		if (ok(r)) return r!;
		await wait(10);
	}
	throw new Error(`never so in ${person}'s list: ${JSON.stringify(await listed(person, id))}`);
}

describe('the lobby', () => {
	it('lists a room for whoever made or joined it, and says who is in it', async () => {
		const name = await room();
		expect(await listed('gina', name)).toMatchObject({ role: 'owner', by: 'Gina', here: [] });
		expect(await listed('bob', name)).toBeUndefined();
		const gina = await Page.open(name, 'gina');
		const bob = await Page.open(name, 'bob');
		const seen = await until('bob', name, (r) => r?.here.length === 2);
		expect(seen).toMatchObject({
			role: 'player',
			by: 'Gina',
			name: gina.thing('Mill Creek')?.name
		});
		expect(JSON.stringify(seen), 'an id of someone else').not.toMatch(/"(gina|bob)"/);
		gina.close();
		await until('bob', name, (r) => r?.here.join() === 'Bob');
		bob.close();
		const left = await until('bob', name, (r) => !r?.here.length);
		expect(Date.now() - left.played!).toBeLessThan(5000);
	});

	it('hears a new name, and nothing of what is played', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		await until('gina', name, (r) => r?.here.length === 1);
		const rows = () =>
			db.prepare('SELECT * FROM room JOIN member ON room = id WHERE id = ?').bind(name).all();
		const before = (await rows()).results;
		await gina.hit('Bob', '-1');
		await gina.send({ t: 'rename', id: gina.thing('Bob').id, name: 'Rob' });
		await wait(100);
		expect((await rows()).results).toEqual(before);
		await gina.send({ t: 'rename', id: gina.view.room, name: 'The Mill' });
		await until('gina', name, (r) => r?.name === 'The Mill');
		await gina.send({ t: 'undo' });
		await until('gina', name, (r) => r?.name !== 'The Mill');
	});

	it('names a room for its GMs only, and tells its open pages', async () => {
		const name = await room();
		const bob = await Page.open(name, 'bob');
		expect(why(await at(name).rename('bob', 'Mine'))).toContain("isn't yours to change");
		expect(why(await at(name).rename('nobody', 'Mine'))).toBeTruthy();
		expect(why(await at(name).rename('gina', '  '))).toBe('A thing needs a name.');
		expect(await at(name).rename('gina', 'Friday')).toEqual({});
		await bob.until(() => bob.thing('Friday')?.id === bob.view.room);
		await until('bob', name, (r) => r?.name === 'Friday');
	});

	it('forgets a room for one person until they open it again', async () => {
		const name = await room();
		(await Page.open(name, 'bob')).close();
		await until('bob', name, (r) => !!r && !r.here.length);
		await forget(db, name, 'bob');
		await forget(db, name, 'gina');
		expect(await listed('bob', name)).toBeUndefined();
		expect(await listed('gina', name), 'an owner lost their room').toBeDefined();
		(await Page.open(name, 'alice')).close();
		await until('gina', name, (r) => !!r?.played && !r.here.length);
		expect(await listed('bob', name)).toBeUndefined();
		await Page.open(name, 'bob');
		await until('bob', name, (r) => r?.here.join() === 'Bob');
	});

	it('lets one person have twenty rooms, asked for one by one or all at once', async () => {
		const make = (i: number) => reserve(db, { id: `cap${i}`, owner: 'max' }, CAPS.rooms);
		const made = await Promise.all(Array.from({ length: 25 }, (_, i) => make(i)));
		expect(made.filter(Boolean)).toHaveLength(20);
		expect(await make(30)).toBe(false);
		await bury(db, `cap${made.indexOf(true)}`, 'max');
		expect(await make(31)).toBe(true);
		const name = await room();
		await Page.open(name, 'max');
		expect(why(await at(name).handOver('gina', 'max', CAPS.rooms))).toBe(
			'Max has 20 rooms already.'
		);
		expect((await listed('gina', name))!.role).toBe('owner');
		expect(await take(db, name, 'max', CAPS.rooms)).toBe(false);
	});

	it('doesn’t believe for ever that someone is there', async () => {
		const people = [{ id: 'tom', name: 'Tom', gm: true, here: true }];
		const lost = { id: 'lost', name: 'Lost', owner: 'tom', people };
		await keepCopy(db, { ...lost, played: Date.now() - DAY - 1 });
		expect((await listed('tom', 'lost'))!.here).toEqual([]);
		await keepCopy(db, { ...lost, played: Date.now() });
		expect((await listed('tom', 'lost'))!.here).toEqual(['Tom']);
	});

	it('shows an admin every room, and says which are theirs', async () => {
		const name = await room();
		expect((await listRooms(db, 'root')).length).toBe(0);
		const all = await listRooms(db, 'root', true);
		expect(all.find((r) => r.id === name)).toMatchObject({ role: 'admin', by: 'Gina' });
	});
});

describe('a room with two GMs', () => {
	it('shows the second one all of it, and takes that back', async () => {
		const name = await room();
		const [gina, bob, alice] = [
			await Page.open(name, 'gina'),
			await Page.open(name, 'bob'),
			await Page.open(name, 'alice')
		];
		const no = 'Only the room’s owner can do that.';
		expect(await bob.send({ t: 'gm', id: 'bob', gm: true })).toBe(no);
		const before = structuredClone(bob.view);
		expect(bob.thing('The cellar')).toBeUndefined();
		await gina.send({ t: 'gm', id: 'bob', gm: true });
		await bob.until(() => bob.view.me.gm && !!bob.thing('The cellar'));
		expect(bob.view.things.length).toBe(gina.view.things.length);
		expect((await until('bob', name, (r) => r?.role === 'gm')).role).toBe('gm');
		expect(await bob.send({ t: 'gm', id: 'alice', gm: true })).toBe(no);
		expect(await bob.send({ t: 'gm', id: 'gina', gm: false })).toBe(no);
		expect(await gina.send({ t: 'gm', id: 'gina', gm: false })).toBe('The owner is always a GM.');
		expect(await gina.send({ t: 'gm', id: 'nobody', gm: true })).toContain('not here');
		expect(why(await at(name).remove('bob', false))).toBe(no);
		expect(why(await at(name).handOver('bob', 'bob', 20))).toBe(no);
		await gina.send({ t: 'gm', id: 'bob', gm: false });
		await bob.until(() => !bob.view.me.gm);
		expect(bob.view).toEqual(before);
		expect(alice.lines()).toContain('Gina (GM): makes Bob a GM');
		expect(JSON.stringify(alice.got)).not.toContain('cellar');
	});

	it('goes to a new owner, whom the old one can’t undo', async () => {
		const name = await room();
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.send({ t: 'gm', id: 'bob', gm: true });
		expect(why(await at(name).handOver('gina', 'nobody', 20))).toContain('not here');
		expect(await at(name).handOver('gina', 'bob', 20)).toEqual({});
		await gina.until(() => gina.view.owner === 'bob');
		expect(gina.view.me.gm, 'the old owner stays a GM').toBe(true);
		expect(await gina.send({ t: 'undo' })).toBe('Only the room’s owner can do that.');
		expect(bob.view.me.gm).toBe(true);
		await until('bob', name, (r) => r?.role === 'owner' && r.by === 'Bob');
		await until('gina', name, (r) => r?.role === 'gm');
		expect(why(await at(name).remove('gina', false))).toBeTruthy();
		expect(await at(name).remove('bob', false)).toEqual({});
	});
});

describe('a deleted room', () => {
	it('is emptied, tells its open pages, and stays struck through for the others', async () => {
		const name = await room();
		const bob = await Page.open(name, 'bob');
		expect(why(await at(name).remove('bob', false))).toBeTruthy();
		expect(await at(name).remove('gina', false)).toEqual({});
		await bob.until(() => !!bob.over);
		expect(bob.over).toBe('Gina deleted this room.');
		expect(await listed('gina', name)).toBeUndefined();
		expect(await listed('bob', name)).toMatchObject({ gone: true, here: [], by: '' });
		await wait(100);
		expect(await listed('gina', name), 'it came back').toBeUndefined();
		expect(await status(name)).toBe(404);
		await forget(db, name, 'bob');
		expect(await listed('bob', name)).toBeUndefined();
	});

	it('can be an admin’s doing, which its owner sees', async () => {
		const name = await room();
		expect(await at(name).remove('root', true)).toEqual({});
		expect(await listed('gina', name)).toMatchObject({ gone: true });
	});
});

describe('a room to try', () => {
	it('lets a guest in, which no other room does, and is gone when its day is over', async () => {
		const guest = 'guest1';
		expect(await status(await room(), guest)).toBe(401);
		const name = await room(undefined, Date.now() + 2000);
		const page = await Page.open(name, guest);
		const bob = await Page.open(name, 'bob');
		await bob.until(() => bob.online.length === 2);
		const gina = await Page.open(name, 'gina');
		gina.got.length = 0;
		await gina.send({ t: 'save' });
		await gina.until(() => gina.got.some((m) => m.t === 'error'));
		await bob.until(() => !!bob.over);
		await page.until(() => !!page.over);
		expect(await listed('bob', name)).toMatchObject({ gone: true });
		expect(await status(name)).toBe(404);
	});
});

describe('a room’s alarm', () => {
	it('is the pointers’ too, and ends no room before its time', async () => {
		const [stays, trial] = [await room(), await room(undefined, Date.now() + 1500)];
		const page = await Page.open(trial, 'guest1');
		await Promise.all([ring(stays), ring(trial)]);
		expect(await status(stays, 'guest1'), 'an alarm let a guest in').toBe(401);
		expect((await Page.open(stays, 'gina')).thing('Bob')).toBeDefined();
		expect(page.over).toBeUndefined();
		await page.until(() => !!page.over);
		expect(await status(trial)).toBe(404);
	});
});

describe('one stranger', () => {
	it('saves twenty systems, and any of them again', async () => {
		const shelf = env.SHELF.get(env.SHELF.idFromName('shelf'));
		const by = { id: 'max', name: 'Max' };
		const put = async (name: string) => {
			const no = await shelf.put(by, { ...millCreek, room: { ...millCreek.room, name } } as never);
			return no && read(no);
		};
		for (let i = 0; i < CAPS.systems; i++) expect(await put(`S${i}`)).toBeUndefined();
		expect(await put('One more')).toContain('You have saved 20 systems.');
		expect(await put('S3')).toBeUndefined();
	});

	it('can’t fill a room with connections', async () => {
		const name = await room();
		for (let i = 0; i < CAPS.socketsEach; i++) await Page.open(name, 'bob');
		expect(await status(name, 'bob')).toBe(429);
		expect((await Page.open(name, 'gina')).online).toHaveLength(2);
	});

	it('is cut off when they send too fast, and nobody else is', async () => {
		const name = await room();
		const [bob, gina] = [await Page.open(name, 'bob'), await Page.open(name, 'gina')];
		const before = await watch(name);
		for (let i = 0; i < CAPS.burst + 200; i++) bob.live({ live: 'drag', id: 'x' });
		await bob.until(() => bob.closed > 0);
		expect(bob.closed).toBe(4429);
		await gina.until(() => gina.online.length === 1);
		expect(await gina.hit('Bob', '-1')).toBeUndefined();
		expect((await watch(name)).woke).toBe(before.woke);
	});
});
