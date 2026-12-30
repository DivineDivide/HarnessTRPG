// What the formulas, conditions and rules of a file name that isn't in it. Only the page can say
// so before they land somewhere and read #REF!.
import { parseLine, recast } from 'engine/formula';
import { EVENTS, givenOf } from '../../worker/given';
import type { Left, Part } from '../../worker/older';
import { say } from '../../worker/say';
import { signed } from '../../worker/sheet';
import type { AnyFile, SystemField, SystemThing } from '../../worker/system';

/** A field that names what is not in its file, each as `thing!field`: a room may have those. */
export interface Loose {
	names: string[];
	left: Left;
}

/** What nothing has, for a name that was gone or hidden before the file was saved. */
const GONE = '#REF!';

type Rule = NonNullable<SystemField['rules']>[number];
const unsigned = (text: string) => signed(text).text;

/** What a line that adds a row fills: columns of the table it adds to, and no fields. */
function filled(line: string): string[] {
	try {
		const { cells = [] } = parseLine(unsigned(line));
		return cells.flatMap(({ key }) => (key.t === 'ref' ? [key.id] : []));
	} catch {
		return [];
	}
}

export function looseIn(file: AnyFile): Loose[] {
	const held = new Set((('clocks' in file && file.clocks) || []).map(({ id }) => id));
	const all: { x: SystemThing; part: Part }[] = [];
	const walk = (x: SystemThing, part?: Part) => {
		all.push({ x, part: part ?? (x.kind === 'room' ? 'rest' : x.kind) });
		const given = givenOf(x, true).map(({ id }) => id as string);
		for (const id of ['', ...given, ...Object.values(EVENTS)]) held.add(`${x.id}!${id}`);
		for (const f of fieldsOf(x)) held.add(`${x.id}!${f.id}`);
		x.holds?.forEach((y) => walk(y, part));
	};
	walk('thing' in file ? file.thing : file.room);
	for (const x of ('templates' in file && file.templates) || []) walk(x, 'template');

	return all.flatMap(({ x, part }) =>
		fieldsOf(x).flatMap((f): Loose[] => {
			const own = new Set((f.columns ?? []).map((c) => c.id));
			const names = namesIn(f).filter(
				(id) => !own.has(id) && !held.has(id.includes('!') ? id : `${x.id}!${id}`)
			);
			if (!names.length) return [];
			const says = say('{field} on {thing} names something that isn’t here.', {
				field: f.label,
				thing: x.name
			});
			const on = part === 'template' || (f.kind !== 'table' && f.kind !== 'clock') ? part : f.kind;
			return [{ names, left: { on, says } }];
		})
	);
}

const fieldsOf = (x: SystemThing) => (Array.isArray(x.fields) ? (x.fields as SystemField[]) : []);

function namesIn(f: SystemField): string[] {
	const out: string[] = [];
	const read = (text: string, but: string[] = []) => {
		if (text.includes(GONE)) out.push(GONE);
		recast(unsigned(text), (m) => void (m.k === 'ref' && !but.includes(m.id) && out.push(m.id)));
	};
	const rule = ({ when, if: only, then }: Rule) => {
		out.push('tick' in when ? when.tick : when.press);
		read(only ?? '');
		for (const line of then) read(line, filled(line));
	};
	for (const o of [f, ...(f.columns ?? [])]) {
		for (const text of [o.formula, o.showIf]) if (text) read(text);
		if (o.from) out.push(unsigned(o.from));
		o.rules?.forEach(rule);
	}
	if (f.kind === 'table' && Array.isArray(f.value))
		for (const r of f.value) if (typeof r === 'object' && r.link) out.push(unsigned(r.link.table));
	return out;
}
