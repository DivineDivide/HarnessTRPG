import type { LiveRule } from '.';

export const drag = {
	/** A thing on its way across its scene, in squares and parts of one. Neither: it was let go. */
	drag: ((table, v, { id, x, y }) => {
		const { tree } = table;
		const t = tree.find(id);
		const scene = t?.parent ? tree.find(t.parent) : undefined;
		if (!t || scene?.kind !== 'scene' || !tree.takes(v, t)) return undefined;
		const gone = x === undefined && y === undefined;
		if (!gone && !(Number.isFinite(x) && Number.isFinite(y))) return undefined;
		return (r) => tree.sees(r, t) && tree.opens(r, scene);
	}) satisfies LiveRule<{ id: string; x?: number; y?: number }>
};
