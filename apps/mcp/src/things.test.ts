// An agent that puts things in a scene of the real room: on its map, on a square, or off it.
import { describe, expect, it } from 'vitest';
import { Page, room, start } from '../../web/worker/testing/pages';
import { agentOf } from '../testing/agent';

start();

describe('an agent that adds and copies', () => {
	it('puts each where it was told to, also off the map', async () => {
		const name = await room();
		const gina = await Page.open(name, 'gina');
		const agent = await agentOf(gina, name);
		const add = (called: string, more: object = {}) => ({
			...{ do: 'add', kind: 'character', name: called, in: 'Cellar' },
			...more
		});
		const copy = (thing: string, called: string, more: object) => ({
			...{ do: 'copy', thing, name: called },
			...more
		});
		const change = (...changes: object[]) => ['edit_things', { changes }] as const;
		await agent.does(
			...change(
				{ do: 'add', kind: 'scene', name: 'Cellar', in: 'room' },
				add('Rat'),
				add('Ghoul', { across: 4, down: 3 }),
				add('Ambusher', { off_map: true }),
				copy('Ghoul', 'Lurker', { off_map: true }),
				copy('Ghoul', 'Brute', { across: 6, down: 5 }),
				copy('Bob', 'Double', { in: 'Cellar', off_map: true })
			)
		);
		for (const half of [{ across: 2 }, { down: 2 }]) {
			const why = await agent.refused(...change(add('Half', half)));
			expect(why).toContain('A square is across and down.');
		}
		await agent.does('apply', { asked: 'Fill the cellar' });
		await gina.until(() => !!gina.thing('Double'));
		const at = (called: string) => {
			const { parent, x, y } = gina.thing(called);
			return [parent === gina.thing('Cellar').id, x, y];
		};
		expect(at('Rat')).toEqual([true, expect.any(Number), expect.any(Number)]);
		expect(at('Ghoul')).toEqual([true, 3, 2]);
		expect(at('Brute')).toEqual([true, 5, 4]);
		for (const hidden of ['Ambusher', 'Lurker', 'Double'])
			expect(at(hidden), hidden).toEqual([true, undefined, undefined]);
	});
});
