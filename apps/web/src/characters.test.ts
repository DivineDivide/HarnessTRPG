import { describe, expect, it } from 'vitest';
import type { ViewThing } from '../worker/protocol';
import { characterOf, inTree, isOpen, walk } from './characters';

const INSIDE: Record<string, string[]> = {
	room: ['mill', 'Ada', 'note'],
	mill: ['Bo', 'Shut', 'sack'],
	Bo: ['Cat', 'knife'],
	sack: ['coin']
};
const PEOPLE = ['Ada', 'Bo', 'Cat', 'Shut'];
const parents = Object.entries(INSIDE).flatMap(([id, ids]) => ids.map((x) => [x, id]));
const thing = (id: string) =>
	({
		id,
		name: id,
		kind: PEOPLE.includes(id) ? 'character' : id === 'room' ? 'room' : 'item',
		parent: Object.fromEntries(parents)[id],
		inside: id !== 'Shut'
	}) as ViewThing;
const things = inTree(thing('room'), (id) => (INSIDE[id] ?? []).map(thing));

describe('inTree', () => {
	it('lists the room, and each thing before what it holds', () => {
		const order = 'room mill Bo Cat knife Shut sack coin Ada note';
		expect(things.map((x) => x.id).join(' ')).toBe(order);
	});
});

describe('walk', () => {
	const from = (id: string, way: 'next' | 'back') => walk(things, thing(id), way)?.id;

	it('goes round the characters one may look inside, either way', () => {
		expect(things.filter(isOpen).map((x) => x.id)).toEqual(['Bo', 'Cat', 'Ada']);
		expect(['Bo', 'Cat', 'Ada'].map((id) => from(id, 'next'))).toEqual(['Cat', 'Ada', 'Bo']);
		expect(['Bo', 'Cat', 'Ada'].map((id) => from(id, 'back'))).toEqual(['Ada', 'Bo', 'Cat']);
	});

	it('begins at either end from the room, and beside it from a closed one', () => {
		expect([from('room', 'next'), from('room', 'back')]).toEqual(['Bo', 'Ada']);
		expect([from('Shut', 'next'), from('Shut', 'back')]).toEqual(['Ada', 'Cat']);
	});

	it('goes nowhere from the only one', () => {
		expect(walk([thing('room'), thing('Bo')], thing('Bo'), 'next')).toBeUndefined();
	});
});

describe('characterOf', () => {
	const of = (id: string) => characterOf(thing(id), thing)?.id;

	it('finds the nearest character that a thing is or is held by', () => {
		expect([of('Cat'), of('knife'), of('Ada')]).toEqual(['Cat', 'Bo', 'Ada']);
		expect([of('coin'), of('room')]).toEqual([undefined, undefined]);
	});
});
