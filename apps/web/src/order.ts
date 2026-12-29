export interface Box {
	id: string;
	left: number;
	right: number;
	top: number;
	bottom: number;
}
export interface Gap {
	/** What stands after the gap; null at the end. */
	before: string | null;
	/** Where the line that shows the gap is drawn. */
	line: { id: string; side: 'before' | 'after' };
}

/** The gap nearest to a point among icons that are read row by row. */
export function gapAt(boxes: Box[], x: number, y: number): Gap | undefined {
	const at = boxes.findIndex((b) => y < b.top || (y <= b.bottom && x < (b.left + b.right) / 2));
	const next = at < 0 ? undefined : boxes[at];
	const last = boxes.at(at < 0 ? -1 : at - 1);
	// Between two rows it is drawn in the row that is pointed at.
	const after = last && (!next || (at > 0 && y >= last.top && y <= last.bottom));
	const by = after ? last : next;
	return by && { before: next?.id ?? null, line: { id: by.id, side: after ? 'after' : 'before' } };
}
