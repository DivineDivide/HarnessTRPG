import { describe, expect, it } from 'vitest';
import { fieldOf } from './fields';
import { Page, room, sleep, start, status, watch } from './testing/pages';

start();

describe('a room', () => {
	it('keeps each page the same as a fresh look at it', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const alice = await Page.open(name, 'alice');
		await gina.until(() => gina.online.length === 2);
		await gina.send({ t: 'owner', id: gina.thing('Alice').id, owner: 'alice' });
		await alice.send({ t: 'move', id: alice.thing('Rope').id, to: alice.thing('Alice').id });
		await alice.send({ t: 'copy', id: alice.thing('Rope').id });
		await gina.send({ t: 'seen', id: gina.thing('Bob').id, who: [] });
		await gina.send({ t: 'move', id: gina.thing('Alice').id, to: gina.thing('The cellar').id });
		await gina.send({ t: 'remove', id: gina.thing('Cultist').id });
		await alice.until(() => !alice.thing('Cultist'));
		const [gina2, alice2] = [await Page.open(name, 'gina'), await Page.open(name, 'alice')];
		expect(gina.view).toEqual(gina2.view);
		expect(alice.view).toEqual(alice2.view);
		expect(alice.lines()).toEqual(alice2.lines().slice(-alice.log.length));
		expect(JSON.stringify(alice.got)).not.toContain('cellar');
	});

	it('sends nobody word of what they may not see', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const bob = await Page.open(name, 'bob');
		await gina.until(() => gina.online.length === 2);
		const heard = bob.got.length;
		await gina.send({ t: 'rename', id: gina.thing('Torn page').id, name: 'Bloody page' });
		await gina.send({ t: 'add', parent: gina.thing('The cellar').id, kind: 'item' });
		// Something he may see, so that silence before it means silence.
		await gina.send({ t: 'rename', id: gina.thing('Bob').id, name: 'Rob' });
		await bob.until(() => !!bob.thing('Rob'));
		expect(bob.got.slice(heard).map((m) => m.t)).toEqual(['change']);
	});

	it('sends a whisper to the one it is for, and nobody else a word, then or later', async () => {
		const name = await room();
		const [gina, alice, bob] = [
			await Page.open(name, 'gina'),
			await Page.open(name, 'alice'),
			await Page.open(name, 'bob')
		];
		await gina.until(() => gina.online.length === 3);
		const heard = [gina.got.length, bob.got.length];
		expect(await alice.send({ t: 'say', text: 'I kept the ledger', to: 'bob' })).toBeUndefined();
		await bob.until(() => bob.lines().at(-1) === 'Alice: I kept the ledger');
		expect(gina.got.length).toBe(heard[0]);
		expect(alice.log.at(-1)).toEqual({ ...bob.log.at(-1), at: expect.any(Number) });
		// As a cultist whom Bob may not see: he hears someone, and nothing says whom.
		const { id } = gina.thing('Cultist');
		await gina.send({ t: 'rename', id, name: 'Osk the Pale' });
		await gina.send({ t: 'seen', id, who: [] });
		await bob.until(() => !bob.view.things.some((t) => t.id === id));
		const from = bob.got.length;
		await gina.send({ t: 'say', text: 'Who is there?', as: id });
		await bob.until(() => bob.lines().at(-1) === 'Someone: Who is there?');
		const sent = JSON.stringify(bob.got.slice(from));
		for (const secret of [id, 'Osk', 'gina', 'Gina']) expect(sent).not.toContain(secret);
		const [gina2, bob2] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		expect(JSON.stringify(gina2.got)).not.toContain('ledger');
		expect(bob2.lines()).toContain('Alice: I kept the ledger');
		expect(bob2.lines()).toContain('Someone: Who is there?');
	});

	it('passes a drag on to those who see it, and keeps nothing', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const bob = await Page.open(name, 'bob');
		await gina.until(() => gina.online.length === 2);
		const [alice, page] = [gina.thing('Alice').id, gina.thing('Torn page').id];
		const [heard, before] = [bob.got.length, await watch(name)];
		gina.live({ live: 'drag', id: page, x: 1, y: 1 });
		bob.live({ live: 'drag', id: page, x: 2, y: 2 });
		gina.live({ live: 'drag', id: alice, x: Infinity, y: 2 });
		gina.live({ live: 'drag', id: alice, x: 2.5, y: 4 });
		await bob.until(() => bob.got.length > heard);
		await gina.hit('Bob', '-1');
		expect(bob.got.slice(heard).map((m) => m.t)).toEqual(['live', 'change']);
		expect(bob.got[heard]).toEqual({
			t: 'live',
			by: 'gina',
			m: { live: 'drag', id: alice, x: 2.5, y: 4 }
		});
		expect(gina.got.some((m) => m.t === 'live')).toBe(false);
		expect((await watch(name)).rows - before.rows).toBe(2);
	});

	it('opens a place for those who may go there, and is silent to the others', async () => {
		const name = await room();
		const [gina, alice, bob] = [
			await Page.open(name, 'gina'),
			await Page.open(name, 'alice'),
			await Page.open(name, 'bob')
		];
		const { id } = gina.thing('The cellar');
		// Bob sees the name of it, which is the most that a closed place shows.
		await gina.send({ t: 'open', id, who: ['alice'] });
		await gina.send({ t: 'seen', id, who: 'all' });
		await bob.until(() => bob.online.length === 3 && !!bob.thing('The cellar'));
		const heard = bob.got.length;
		await gina.send({ t: 'go', id });
		gina.sit({ open: [id] });
		await alice.until(() => alice.got.some((m) => m.t === 'show' && m.id === id));
		await alice.until(() => alice.view.here.some((h) => h.open.includes(id)));
		expect(gina.got.some((m) => m.t === 'show')).toBe(true);
		expect(alice.thing('The cellar').group).toBe(true);
		expect(bob.got.slice(heard)).toEqual([]);
	});

	it('tells who has what open and types where, and never of what is hidden', async () => {
		const name = await room();
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.until(() => gina.online.length === 2);
		const [bobs, page] = [gina.thing('Bob'), gina.thing('Torn page')];
		const heard = bob.got.length;
		const before = await watch(name);
		gina.sit({ open: [page.id], field: { id: page.id, field: page.fields[0].id } });
		gina.live({ live: 'typing', id: page.id, field: page.fields[0].id, text: 'The wheel' });
		// What Bob types on a thing that isn't his goes nowhere.
		bob.live({ live: 'typing', id: bobs.id, field: bobs.fields[0].id, text: '99' });
		const hp = { id: bobs.id, field: bobs.fields[0].id };
		gina.sit({ open: [bobs.id, page.id], field: hp });
		gina.live({ live: 'typing', ...hp, text: '-4' });
		await bob.until(() => bob.got.at(-1)?.t === 'live');
		expect(bob.got.slice(heard).map((m) => m.t)).toEqual(['change', 'live']);
		expect(bob.view.here).toEqual([{ person: 'gina', open: [bobs.id], field: hp }]);
		expect(JSON.stringify(bob.got)).not.toContain(page.id);
		expect(gina.got.some((m) => m.t === 'live')).toBe(false);
		expect((await watch(name)).rows).toBe(before.rows);
		await sleep(name);
		const back = await Page.open(name, 'bob');
		expect(back.view.here).toEqual(bob.view.here);
		gina.close();
		await bob.until(() => !bob.view.here.length);
	});

	it('goes on from what each page has when someone only looks elsewhere', async () => {
		const name = await room();
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.until(() => gina.online.length === 2);
		const [bobs, page] = [gina.thing('Bob').id, gina.thing('Torn page').id];
		const looks = async (at: string) => {
			gina.sit({ open: [at, page] });
			await bob.until(() => bob.view.here[0]?.open[0] === at);
		};
		await gina.hit('Bob', '-1');
		await looks(bobs);
		await gina.hit('Bob', '-1');
		await gina.send({ t: 'rename', id: gina.thing('Cultist').id, name: 'Osk' });
		// Asleep it forgets what it sent, and must know all of it again for the next look.
		await sleep(name);
		await looks(gina.thing('Alice').id);
		await gina.hit('Bob', '-1');
		await bob.until(() => bob.hp('Bob') === gina.hp('Bob'));
		const [gina2, bob2] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		expect(bob.view).toEqual(bob2.view);
		expect(gina.view).toEqual(gina2.view);
		expect(JSON.stringify(bob.got)).not.toContain(page);
	});

	it('writes two rows for a change, however big the room', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		await gina.hit('Bob', '-1');
		const before = await watch(name);
		await gina.hit('Bob', '-1');
		expect((await watch(name)).rows - before.rows).toBe(2);
	});

	it('does a message sent twice once', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const bob = gina.thing('Bob');
		const hit = { t: 'field', id: bob.id, field: fieldOf(bob, 'HP')!.id, text: '-4' } as const;
		await gina.send(hit, { mid: 'once' });
		gina.close();
		await sleep(name);
		const back = await Page.open(name, 'gina');
		await back.send(hit, { mid: 'once', again: true });
		expect(back.hp('Bob')).toBe(7);
		await back.send(hit, { mid: 'twice', again: true });
		expect(back.hp('Bob')).toBe(3);
	});

	it('undoes and redoes, before and after a sleep', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const bob = await Page.open(name, 'bob');
		await gina.hit('Bob', '-4');
		await gina.hit('Bob', '-5');
		await gina.send({ t: 'undo' });
		expect(gina.hp('Bob')).toBe(7);
		await sleep(name);
		await gina.send({ t: 'undo' });
		expect(gina.hp('Bob')).toBe(11);
		expect(await gina.send({ t: 'undo' })).toBe('Nothing to take back.');
		await gina.send({ t: 'redo' });
		await sleep(name);
		await gina.send({ t: 'redo' });
		expect(gina.hp('Bob')).toBe(2);
		expect(await gina.send({ t: 'redo' })).toBe('Nothing to do again.');
		await gina.send({ t: 'undo' });
		await gina.hit('Alice', '-1');
		// A new change leaves nothing to redo, and nobody undoes another's.
		expect(await gina.send({ t: 'redo' })).toBe('Nothing to do again.');
		expect(await bob.send({ t: 'undo' })).toBe('Nothing to take back.');
		await bob.until(() => bob.lines().at(-1) === 'Gina (GM): Alice: HP 15 → 14');
	});

	it('strikes the line of what is taken back, for those who were sent it, then and later', async () => {
		const name = await room();
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.until(() => gina.online.length === 2);
		const struck = (page: Page) => page.log.map((l) => !!l.undone);
		await gina.hit('Bob', '-4');
		const lines = gina.log.length;
		await gina.send({ t: 'undo' });
		await bob.until(() => !!bob.log.at(-1)!.undone);
		expect([gina.log.length, struck(gina).at(-1)]).toEqual([lines, true]);
		expect(struck(await Page.open(name, 'bob')).at(-1)).toBe(true);
		await gina.send({ t: 'redo' });
		await bob.until(() => !bob.log.at(-1)!.undone);
		expect(struck(await Page.open(name, 'bob')).at(-1)).toBe(false);

		// One that someone changed since stays, so its line stands; and so it does later.
		await gina.hit('Bob', '-1');
		await gina.send({ t: 'say', text: 'ouch' });
		await gina.send({ t: 'rename', id: gina.thing('Torn page').id, name: 'Bloody page' });
		const heard = bob.got.length;
		await gina.send({ t: 'undo' });
		expect(gina.log.at(-1)).toMatchObject({ undone: true });
		expect((await Page.open(name, 'gina')).log.at(-1)).toMatchObject({ undone: true });
		// Bob never read of the page: that it was taken back is no news to him either.
		await gina.send({ t: 'say', text: 'done' });
		await bob.until(() => bob.lines().at(-1) === 'Gina (GM): done');
		expect(bob.got.slice(heard)).toHaveLength(1);
	});

	it('leaves a line standing that could not be taken back', async () => {
		const name = await room();
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		await gina.until(() => gina.online.length === 2);
		await gina.send({ t: 'owner', id: gina.thing('Bob').id, owner: 'bob' });
		await gina.send({ t: 'rename', id: gina.thing('Bob').id, name: 'Rob' });
		await bob.until(() => !!bob.thing('Rob'));
		await bob.send({ t: 'rename', id: bob.thing('Rob').id, name: 'Robin' });
		expect(await gina.send({ t: 'undo' })).toBe('Someone has changed that since, so it stays.');
		expect(await gina.send({ t: 'redo' })).toBe('Nothing to do again.');
		const later = await Page.open(name, 'gina');
		expect(later.log.some((l) => l.undone)).toBe(false);
		// The next undo goes on to the step before it.
		expect(await gina.send({ t: 'undo' })).toBeUndefined();
		expect(gina.thing('Robin').owner).toBeUndefined();
	});

	it('leaves nothing behind of a change that is refused', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const rope = gina.thing('Rope').id;
		expect(await gina.send({ t: 'move', id: rope, to: rope })).toContain("can't go inside itself");
		expect(await gina.send({ t: 'nonsense' } as never)).toContain('out of date');
		expect((await Page.open(name, 'gina')).view).toEqual(gina.view);
	});

	it('stores nothing at an address with no room', async () => {
		expect(await status('nowhere')).toBe(404);
		expect((await watch('nowhere')).rows).toBe(0);
	});
});
