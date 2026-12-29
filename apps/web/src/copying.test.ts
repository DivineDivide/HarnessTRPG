import { expect, test } from 'vitest';
import type { ViewThing } from '../worker/protocol';
import type { Kind } from '../worker/tree';
import { pastesInto } from './copying';

const thing = (kind: Kind, parent?: string) => ({ id: kind, kind, parent }) as ViewThing;

test('a copy goes into what is for holding things', () => {
	expect(pastesInto(thing('character', 'mill'), 'item')).toBe('character');
	expect(pastesInto(thing('scene', 'room'), 'character')).toBe('scene');
	expect(pastesInto(thing('room'), 'note')).toBe('room');
});

test('and beside what is not, or is of its own kind', () => {
	expect(pastesInto(thing('note', 'pack'), 'item')).toBe('pack');
	expect(pastesInto(thing('item', 'pack'), 'item')).toBe('pack');
	expect(pastesInto(thing('character', 'mill'), 'character')).toBe('mill');
});
