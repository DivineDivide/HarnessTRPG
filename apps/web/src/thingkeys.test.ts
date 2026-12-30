import { expect, test } from 'vitest';
import type { ViewThing } from '../worker/protocol';
import { thingKeys } from './thingkeys';

const thing = (more: Partial<ViewThing> = {}) =>
	({ id: 'goblin', kind: 'character', edit: true, take: true, seen: 'all', ...more }) as ViewThing;
const mill = thing({ id: 'mill', kind: 'scene' });
const pack = thing({ id: 'pack', kind: 'backpack' });
const keys = (x: ViewThing, holder?: ViewThing) =>
	thingKeys(x, holder, 'bob')
		.map((k) => k.keys)
		.join(' ');
const sent = (x: ViewThing, holder: ViewThing, key: string) =>
	thingKeys(x, holder, 'bob').find((k) => k.keys === key)?.send;

test('only what stands on a map is marked, and what is off it can go there', () => {
	const on = thing({ x: 1, y: 2 });
	expect(keys(on, mill)).toBe('m p mod+d h');
	expect(sent(on, mill, 'p')).toEqual({ t: 'offMap', id: 'goblin', to: 'mill' });
	expect(keys(thing(), mill)).toBe('p mod+d h');
	expect(sent(thing(), mill, 'p')).toEqual({ t: 'move', id: 'goblin', to: 'mill' });
	expect(keys(thing(), pack)).toBe('mod+d h');
});

test('nobody has a key for what they may not do', () => {
	const theirs = { edit: false, take: false, seen: undefined };
	expect(keys(thing({ ...theirs, x: 1, y: 2 }), mill)).toBe('m');
	expect(keys(thing(theirs), pack)).toBe('');
	expect(keys(thing(), thing({ ...pack, edit: false }))).toBe('h');
	expect(keys(thing({ kind: 'room', seen: undefined }))).toBe('');
});

test('hiding and showing are two keys, and each is there while it changes something', () => {
	const seen = (who: string[]) => keys(thing({ seen: who }), pack);
	expect(seen([])).toBe('mod+d shift+h');
	expect(seen(['bob'])).toBe('mod+d shift+h');
	expect(seen(['bob', 'alice'])).toBe('mod+d h shift+h');
	expect(sent(thing(), pack, 'h')).toEqual({ t: 'seen', id: 'goblin', who: [] });
});
