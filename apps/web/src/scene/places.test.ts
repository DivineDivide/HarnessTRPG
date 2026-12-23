import { describe, expect, it } from 'vitest';
import type { ViewThing } from '../../worker/protocol';
import { placesOf } from './places';

describe('placesOf', () => {
	it('hangs each scene from the one that holds it, and draws nothing else', () => {
		const inside: Record<string, string[]> = {
			land: ['town', 'bob', 'wood'],
			town: ['inn', 'mill']
		};
		const thing = (id: string) =>
			({ id, name: id, kind: id === 'bob' ? 'character' : 'scene' }) as ViewThing;
		const { places, lines } = placesOf(thing('land'), (id) => (inside[id] ?? []).map(thing));
		expect(places.map((p) => [p.place.id, p.parent?.place.id, p.depth, p.line])).toEqual([
			['land', undefined, 0, 1.25],
			['town', 'land', 1, 0.5],
			['inn', 'town', 2, 0],
			['mill', 'town', 2, 1],
			['wood', 'land', 1, 2]
		]);
		expect(lines).toBe(3);
	});
});
