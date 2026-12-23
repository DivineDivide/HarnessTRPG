import { lay } from 'engine/map';
import type { ViewThing } from '../../worker/protocol';

export interface Place {
	place: ViewThing;
	/** The one it hangs from; none for the scene the map is of. */
	parent?: Place;
	/** Its column, and its line counted in places. */
	depth: number;
	line: number;
}

/** A scene and the scenes inside it, however deep, as a map: each hangs from what holds it. */
export function placesOf(
	scene: ViewThing,
	holds: (id: string) => ViewThing[]
): { places: Place[]; lines: number } {
	const all = new Map<string, ViewThing>();
	const parents: Record<string, string> = {};
	const walk = (at: ViewThing, parent: string) => {
		all.set(at.id, at);
		parents[at.id] = parent;
		for (const x of holds(at.id)) if (x.kind === 'scene') walk(x, at.id);
	};
	walk(scene, '');
	const { spots, lines } = lay([...all.keys()], parents);
	const places = new Map<string, Place>();
	for (const { id, parent, depth, line } of spots)
		places.set(id, { place: all.get(id)!, parent: places.get(parent ?? ''), depth, line });
	return { places: [...places.values()], lines };
}
