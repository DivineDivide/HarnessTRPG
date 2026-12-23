import { describe, expect, it } from 'vitest';
import { fieldOf } from './fields';
import type { ViewThing } from './protocol';
import { Page, room, sleep, start } from './testing/pages';

start();

describe('formulas in a room', () => {
	it('sends Bob the answer the GM lets him have, and no other word of what is hidden', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const cultist = gina.thing('Cultist');
		await gina.send({ t: 'seen', id: cultist.id, who: [] });
		await gina.send({ t: 'field', id: cultist.id, field: hp(cultist), text: '4815162/2342108' });
		const bob = await Page.open(name, 'bob');
		await gina.send({ t: 'owner', id: gina.thing('Bob').id, owner: 'bob' });
		await bob.until(() => bob.thing('Bob').edit);
		const answer = (label: string) => fieldOf(bob.thing('Bob'), label)?.value;
		const add = (page: Page, label: string, text: string) =>
			page.send({ t: 'addField', id: bob.thing('Bob').id, label, text });

		await add(bob, 'Typed', '=Cultist!HP');
		await add(bob, 'By id', `=@{${cultist.id}!${hp(cultist)}}`);
		expect([answer('Typed'), answer('By id')]).toEqual(['#REF!', '#REF!']);
		expect(JSON.stringify(bob.got)).not.toMatch(/4815162|2342108/);
		await add(gina, 'Omen', '=Cultist!HP');
		await bob.until(() => answer('Omen') === '4815162');

		// He typed the name himself, so that field's own text is the one place it may stand.
		const got = JSON.stringify(bob.got).replaceAll('"formula":"Cultist!HP"', '');
		for (const secret of ['Cultist', cultist.id, hp(cultist), '2342108'])
			expect(got).not.toContain(secret);
		expect(got.match(/4815162/g)).toHaveLength(1);

		// What he sees of an open thing goes once it is hidden, and a sleep changes nothing.
		await gina.send({ t: 'open', id: cultist.id, who: ['bob'] });
		await gina.send({ t: 'seen', id: cultist.id, who: ['bob'] });
		await bob.until(() => answer('By id') === '4815162');
		await sleep(name);
		await gina.send({ t: 'seen', id: cultist.id, who: [] });
		await bob.until(() => answer('By id') === '#REF!');
		expect((await Page.open(name, 'bob')).view.things).toEqual(bob.view.things);
	});

	it('opens a room of formulas made to be too much for it', async () => {
		const chain = (n: number) =>
			Array.from({ length: n }, (_, i) => ({
				id: `s${i}`,
				label: `S${i}`,
				kind: 'formula',
				formula: i < n - 1 ? `{GM}@{t${Math.floor((i + 1) / 50)}!s${i + 1}}+1` : '1'
			}));
		const links = chain(1000);
		const holds = Array.from({ length: 20 }, (_, i) => ({
			id: `t${i}`,
			kind: 'item',
			name: `T${i}`,
			fields: [
				...links.slice(i * 50, i * 50 + 50),
				{ label: 'Deep', kind: 'formula', formula: `${'-'.repeat(20_000)}1` },
				{ label: 'Wide', kind: 'formula', formula: `1${'+1'.repeat(10_000)}` },
				{ label: 'Stars', kind: 'formula', formula: `COUNTIF(REPT("a",32000),"*a*a*a*b")` }
			]
		}));
		const name = await room({
			format: 2,
			dice: 'DiceBot',
			room: { kind: 'room', name: 'Heavy', holds }
		});
		const gina = await Page.open(name, 'gina');
		const s = (i: number) => fieldOf(gina.thing(`T${Math.floor(i / 50)}`), `S${i}`)!.value;
		expect([s(0), s(400), s(999)]).toEqual(['#NUM!', '#NUM!', '1']);
		// The deepest that is promised.
		expect(s(1000 - 200)).toBe('200');
		expect(fieldOf(gina.thing('T0'), 'Deep')!.value).toBe('#NUM!');
		expect(fieldOf(gina.thing('T0'), 'Stars')!.value).toBe('0');
	});
});

const hp = (t: ViewThing) => fieldOf(t, 'HP')!.id;
