// What works with what: formulas that read another thing, tables that draw on one, and rules that
// hear one. Told only from what this person was sent, so nothing here knows of a hidden link.
import type { When } from 'engine/doc';
import { recast } from 'engine/formula';
import { plainName } from 'engine/markdown';
import { isEvent } from '../../worker/given';
import type { ViewColumn, ViewField, ViewRule, ViewThing } from '../../worker/protocol';

export interface Wire {
	thing: ViewThing;
	/** Which of the two is where, by the fields' names: what reads, and what it reads. */
	links: { by: string; of: string }[];
}

interface Working {
	formula?: string;
	showIf?: string;
	from?: string;
	rules?: readonly ViewRule[];
}

/** The ids a formula or a line of a rule names: a field of its own thing, or `thing!field`. */
function named(text: string | undefined): string[] {
	const ids: string[] = [];
	if (text) recast(text, (m) => void (m.k === 'ref' && ids.push(m.id)));
	return ids;
}

const heard = (when: When) => ('press' in when ? when.press : when.tick);

const readsOf = ({ formula, showIf, from, rules }: Working): string[] => [
	...named(formula),
	...named(showIf),
	...(from ? [from] : []),
	...(rules ?? []).flatMap((r) => [
		heard(r.when),
		...named(r.if),
		...(r.then ?? []).flatMap((line) => named(line))
	])
];

/** What a field of another thing is called; '' is the thing itself, as when a Move is pressed. */
function called(thing: ViewThing, id: string): string {
	for (const f of thing.fields) {
		if (f.id === id) return plainName(f.label);
		const column = (f.columns as readonly ViewColumn[] | undefined)?.find((c) => c.id === id);
		if (column) return `${plainName(f.label)} › ${column.name}`;
	}
	return '';
}

/** Everything `x` reads of others, by the other's id. */
function reads(x: ViewThing): { by: string; to: string; id: string }[] {
	const of = (f: ViewField): Working[] => [
		f as Working,
		...((f.columns ?? []) as readonly Working[])
	];
	return x.fields.flatMap((f) =>
		of(f).flatMap((part) =>
			readsOf(part).flatMap((ref) => {
				const [to, id] = ref.split('!');
				if (id === undefined || to === x.id) return [];
				return [{ by: plainName(f.label), to, id: isEvent(id) ? '' : id }];
			})
		)
	);
}

function add(to: Map<string, Wire>, thing: ViewThing, by: string, of: string) {
	const wire = to.get(thing.id) ?? { thing, links: [] };
	if (!wire.links.some((l) => l.by === by && l.of === of)) wire.links.push({ by, of });
	to.set(thing.id, wire);
}

/** What `thing` takes from others, and what others take from it. */
export function wiresOf(things: ReadonlyMap<string, ViewThing>, thing: ViewThing) {
	const takes = new Map<string, Wire>();
	const gives = new Map<string, Wire>();
	for (const { by, to, id } of reads(thing)) {
		const other = things.get(to);
		if (other) add(takes, other, by, called(other, id));
	}
	for (const x of things.values())
		if (x.id !== thing.id)
			for (const { by, to, id } of reads(x))
				if (to === thing.id) add(gives, x, by, called(thing, id));
	return { takes: [...takes.values()], gives: [...gives.values()] };
}
