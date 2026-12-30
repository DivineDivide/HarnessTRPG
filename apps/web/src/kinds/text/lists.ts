// What a list in a text offers whoever reads it: `{Weapons}` the rows of a table on the same
// thing, `{Keeper!Weapons}` those of another's. It looks only in what this person was sent, so
// it can tell them of nothing they may not see, nor that there is something.
import { nameColumn } from 'engine/doc';
import type { Tables } from 'engine/markdown';
import { labelOf } from '../../../worker/fields';
import type { ViewField, ViewThing } from '../../../worker/protocol';
import { columnsOf, rowName, rowsOf } from '../table/table';

/** The tables of a room by what a text calls them; null where several are called that. */
export type Index = ReadonlyMap<string, ViewField | null>;

const key = (name: string) =>
	name
		.split('!')
		.map((part) => part.trim().toLowerCase())
		.join('!');
/** A table on the text's own thing: no name that is typed in a list holds a line's end. */
const own = (id: string, name: string) => `${id}\n${key(name)}`;

function namesIn(f: ViewField): readonly string[] {
	const columns = columnsOf(f);
	const by = nameColumn({ columns })?.id ?? '';
	const names = rowsOf(f).map((r) => (r.off?.includes(by) ? '' : rowName(columns, r)));
	// The text keeps what is picked between its braces, so it can hold none.
	return [...new Set(names)].filter((name) => name && !/[{}\n]/.test(name));
}

export function indexOf(things: Iterable<ViewThing>): Index {
	const all = new Map<string, ViewField | null>();
	for (const t of things)
		for (const f of t.fields) {
			if (f.kind !== 'table') continue;
			const label = labelOf(f);
			for (const k of [own(t.id, label), key(`${t.name}!${label}`)])
				all.set(k, all.has(k) ? null : f);
		}
	return all;
}

/** The tables that a text on this thing can name. */
export const tablesFor =
	(index: () => Index, self: string): Tables =>
	(ref) => {
		const f = index().get(own(self, ref)) ?? index().get(key(ref));
		return f ? namesIn(f) : undefined;
	};
