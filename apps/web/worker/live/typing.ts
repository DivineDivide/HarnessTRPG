import { shownTo } from '../formulas';
import type { LiveRule } from '.';

/** As much as is passed on of a long text; the whole of it comes when it is saved. */
export const TYPED_MOST = 4096;

export const typing = {
	/** What someone has typed into a field and not saved yet. */
	typing: ((table, v, { id, field, text }) => {
		const { tree } = table;
		const t = tree.find(id);
		const f = t?.fields.find((x) => x.id === field);
		if (!t || !f || !tree.edits(v, t) || typeof text !== 'string') return undefined;
		// How a formula works is not for every reader: it may name what they can't see.
		if (text.length > TYPED_MOST || f.kind === 'formula') return undefined;
		return shownTo(table, t, f);
	}) satisfies LiveRule<{ id: string; field: string; text: string }>
};
