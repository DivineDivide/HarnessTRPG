// Where each node of a tree is drawn, and which of them is beside another.
import { lay } from 'engine/map';
import type { ViewField } from '../../../worker/protocol';

type Node = NonNullable<ViewField['nodes']>[number];
export interface Spot extends Node {
	/** The one it hangs from. */
	up?: Spot;
	/** Its column, and its line counted in nodes. */
	depth: number;
	line: number;
}

export function drawingOf(nodes: readonly Node[]) {
	const by = new Map(nodes.map((n) => [n.id, n]));
	const { spots: laid, lines } = lay(
		[...by.keys()],
		Object.fromEntries(nodes.map((n) => [n.id, n.parent ?? '']))
	);
	const at = new Map<string, Spot>();
	for (const { id, parent, depth, line } of laid)
		at.set(id, { ...by.get(id)!, up: at.get(parent ?? ''), depth, line });
	const spots = [...at.values()];

	/** The node an arrow leads to: what it hangs from, its first child, or the next in its column. */
	function beside(id: string, arrow: string): string | undefined {
		const from = at.get(id);
		if (!from) return undefined;
		const column = spots.filter((s) => s.depth === from.depth).sort((a, b) => a.line - b.line);
		const to = {
			ArrowLeft: from.up,
			ArrowRight: spots.find((s) => s.up === from),
			ArrowUp: column[column.indexOf(from) - 1],
			ArrowDown: column[column.indexOf(from) + 1]
		}[arrow];
		return to?.id;
	}
	return { spots, lines, deep: Math.max(0, ...spots.map((s) => s.depth)), beside };
}

/** A node and all that it hangs from, up to its root. */
export function branch(spots: readonly Spot[], id: string): Set<string> {
	const on = new Set<string>();
	for (let s = spots.find((x) => x.id === id); s; s = s.up) on.add(s.id);
	return on;
}
