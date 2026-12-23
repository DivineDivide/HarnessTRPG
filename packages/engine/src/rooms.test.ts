import { describe, expect, it } from 'vitest';
import { can, ordered, type ListedRoom } from './rooms';

const room = (name: string, made: number, more?: Partial<ListedRoom>): ListedRoom => ({
	id: name,
	name,
	by: 'Gina',
	made,
	role: 'owner',
	here: [],
	...more
});

const names = (list: ListedRoom[]) => list.map((r) => r.name);

describe('ordered', () => {
	const old = room('Ashen', 100, { played: 500 });
	const live = room('Delve', 200, { here: ['Gina'], played: 300 });
	const fresh = room('Chase', 400);
	const bare = room('Bare', 50);

	it('puts rooms someone is in first, then the latest played', () => {
		expect(names(ordered([old, fresh, live], 'played', 'en'))).toEqual(['Delve', 'Ashen', 'Chase']);
	});

	it('ranks a room never played by when it was made', () => {
		expect(names(ordered([bare, fresh, old], 'played', 'en'))).toEqual(['Ashen', 'Chase', 'Bare']);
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
	it('lets a second GM name the room but not share, hand over or delete it', () => {
		expect(can('gm', 'rename')).toBe(true);
		for (const act of ['share', 'transfer', 'delete'] as const) expect(can('gm', act)).toBe(false);
	});

	it('lets an owner do all but forget a room that is theirs', () => {
		for (const act of ['rename', 'share', 'transfer', 'delete'] as const)
			expect(can('owner', act)).toBe(true);
		expect(can('owner', 'forget')).toBe(false);
	});

	it('lets a player only forget, and an admin only delete', () => {
		const all = ['rename', 'share', 'transfer', 'delete', 'forget'] as const;
		expect(all.filter((a) => can('player', a))).toEqual(['forget']);
		expect(all.filter((a) => can('admin', a))).toEqual(['delete']);
	});
});
