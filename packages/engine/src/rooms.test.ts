import { describe, expect, it } from 'vitest';
import { can, ordered, type Listed } from './rooms';

const room = (name: string, created: number, summary?: Listed['summary']): Listed => ({
	token: name,
	name,
	owner: 'gm@example.com',
	created,
	role: 'owner',
	...(summary && { summary })
});

const names = (list: Listed[]) => list.map((r) => r.name);

describe('ordered', () => {
	const old = room('Ashen', 100, { characters: 2, here: [], played: 500 });
	const live = room('Delve', 200, { characters: 6, here: [{ name: 'GM', color: 0 }], played: 300 });
	const fresh = room('Chase', 400, { characters: 0, here: [] });
	const silent = room('Bare', 50);

	it('puts rooms someone is in first, then the latest played', () => {
		expect(names(ordered([old, fresh, live], 'played', 'en'))).toEqual(['Delve', 'Ashen', 'Chase']);
	});

	it('ranks a room never played, or that did not answer, by when it was made', () => {
		expect(names(ordered([silent, fresh, old], 'played', 'en'))).toEqual([
			'Ashen',
			'Chase',
			'Bare'
		]);
	});

	it('sorts newest first, or by name', () => {
		expect(names(ordered([old, live, fresh], 'new', 'en'))).toEqual(['Chase', 'Delve', 'Ashen']);
		expect(names(ordered([live, fresh, old], 'name', 'en'))).toEqual(['Ashen', 'Chase', 'Delve']);
	});

	it('leaves the list it was given as it was', () => {
		const list = [old, live];
		ordered(list, 'name', 'en');
		expect(names(list)).toEqual(['Ashen', 'Delve']);
	});
});

describe('can', () => {
	it('lets a co-GM run the game but not own the room', () => {
		expect(can('gm', 'gm')).toBe(true);
		expect(can('gm', 'delete')).toBe(false);
		expect(can('gm', 'share')).toBe(false);
	});

	it('gives an owner and root the same acts, since root differs by scope', () => {
		for (const act of ['see', 'gm', 'rename', 'share', 'transfer', 'delete'] as const) {
			expect(can('owner', act)).toBe(true);
			expect(can('root', act)).toBe(true);
		}
	});

	it('refuses every act to an address with no role there', () => {
		expect(can(null, 'see')).toBe(false);
		expect(can(null, 'gm')).toBe(false);
	});
});
