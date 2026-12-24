import { describe, expect, it } from 'vitest';
import { Page, room, sleep, start } from '../testing/pages';

start();

/** A room with a clock; Bo loses a point of HP a turn, and the hidden Cultist counts them. */
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		id: 'room',
		kind: 'room',
		name: 'R',
		fields: [{ id: 'turn', label: 'Turn', kind: 'clock' }],
		holds: [
			{
				kind: 'character',
				name: 'Bo',
				open: 'all',
				fields: [
					{
						id: 'hp',
						label: 'HP',
						kind: 'resource',
						value: { cur: 9, max: 9 },
						rules: [{ id: 'a', when: { tick: 'room!turn' }, then: ['{GM}HP -= 1'] }]
					}
				]
			},
			{
				id: 'cultist',
				kind: 'character',
				name: 'Cultist',
				seen: 'gm',
				fields: [
					{
						id: 'doom',
						label: 'Doom',
						kind: 'number',
						value: 0,
						rules: [
							{ id: 'b', when: { tick: 'room!turn' }, then: ['{GM}Doom += 1'] },
							{ id: 'c', when: { press: 'ritual!' }, then: ['{GM}Doom += 10'] },
							{ id: 'd', when: { press: 'shoot!' }, then: ['{GM}Doom += 100'] }
						]
					}
				],
				holds: [{ id: 'ritual', kind: 'move', name: 'Ritual', fields: {} }]
			},
			{ id: 'shoot', kind: 'move', name: 'Shoot', fields: { Dice: '1d6' } }
		]
	}
};

const look = (page: Page) => {
	const root = page.view.things.find((t) => t.kind === 'room')!;
	const turn = root.fields[0];
	return { root, turn, now: turn.value as unknown as number };
};
const press = (page: Page, t: 'next' | 'back', at = look(page).now) => {
	const { root, turn } = look(page);
	return page.send({ t, id: root.id, field: turn.id, at });
};

describe('a turn in the real room', () => {
	it('is taken back long after, through a sleep, with all it did', async () => {
		const name = await room(file);
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		const doom = () => gina.thing('Cultist').fields[0].value;
		await Promise.all([press(gina, 'next', 1), press(gina, 'next', 1)]);
		expect([look(gina).now, gina.hp('Bo'), doom()]).toEqual([2, 8, 1]);
		await press(gina, 'next');
		for (let i = 0; i < 30; i++) await gina.send({ t: 'roll', text: '1d6' });
		await gina.send({ t: 'rename', id: gina.thing('Bo').id, name: 'Beau' });
		await sleep(name);
		await press(gina, 'back');
		await press(gina, 'back');
		expect([look(gina).now, gina.hp('Beau'), doom()]).toEqual([1, 9, 0]);
		expect(await press(gina, 'back')).toMatch(/first turn/);
		expect(await press(bob, 'next')).toMatch(/isn't yours to change/);
		await bob.until(() => look(bob).now === 1);
		expect(bob.lines().at(-1)).toBe('Gina (GM): Back: Turn 2 → 1 · Beau: HP 8/9 → 9/9');
		expect(JSON.stringify(bob.got)).not.toMatch(/Cultist|Doom/);
	});

	it('finds the turn that still stands, however often it was undone and played again', async () => {
		const gina = await Page.open(await room(file), 'gina');
		await press(gina, 'next');
		await gina.hit('Bo', '-3');
		await press(gina, 'back');
		// Three points were lost since, so of the turn only its count comes back.
		expect([look(gina).now, gina.hp('Bo')]).toEqual([1, 5]);
		await press(gina, 'next');
		await gina.send({ t: 'undo' });
		await gina.send({ t: 'undo' });
		expect([look(gina).now, gina.hp('Bo')]).toEqual([2, 5]);
		await gina.send({ t: 'undo' });
		expect(gina.hp('Bo')).toBe(8);
		await press(gina, 'back');
		expect([look(gina).now, gina.hp('Bo')]).toEqual([1, 9]);
	});

	it('is silent of a press that only the GM may know of, and no step of who made it', async () => {
		const name = await room(file);
		const [gina, bob] = [await Page.open(name, 'gina'), await Page.open(name, 'bob')];
		const quiet = bob.got.length;
		await gina.send({ t: 'press', id: gina.thing('Ritual').id });
		await bob.send({ t: 'press', id: bob.thing('Shoot').id });
		// His own roll and its answer are all that came: nothing of what either press did unseen.
		expect(bob.got.slice(quiet).map((m) => m.t)).toEqual(['change', 'ack']);
		expect(gina.thing('Cultist').fields[0].value).toBe(110);
		expect(await bob.send({ t: 'undo' })).toBe('Nothing to take back.');
		expect(JSON.stringify(bob.got)).not.toMatch(/Cultist|Doom|Ritual/);
	});
});
