// Files in and out of a room that is open. What a person takes out is what they are sent, and a
// file only ever adds.
import type { Column, Row, Rule } from 'engine/doc';
import { valueOf, type FieldData } from '../fields';
import { HIDDEN } from '../formulas';
import { LIMITS, TableError } from '../limits';
import type { ViewField, ViewRow, ViewThing } from '../protocol';
import { say, type Words } from '../say';
import {
	checkTemplates,
	readBrought,
	writeAll,
	writeSystem,
	type AnyFile,
	type SystemField,
	type SystemThing,
	type Template,
	type ThingFile
} from '../system';
import type { Result, Table } from '../table';
import { GM, newId, refer, type Thing, type ThingData, type Viewer } from '../tree';

const NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * Its rules without those that name what this person may not know of: by an id, which they
 * are sent as #REF!, or by a hidden thing's name.
 */
function known(rules: Rule[] | undefined, hidden: string[]): Rule[] | undefined {
	const left = rules?.filter((r) => {
		const text = JSON.stringify(r).toLowerCase();
		return !text.includes(HIDDEN.toLowerCase()) && !hidden.some((name) => text.includes(name));
	});
	return left?.length ? left : undefined;
}

/** A field as this person has it. One whose formula is not theirs to read is its answer. */
function fieldFor(f: ViewField, hidden: string[]): SystemField {
	const { options: _, off: __, why: ___, offWhy: ____, rules, columns, value, ...rest } = f;
	const own = known(rules as Rule[] | undefined, hidden);
	const out = { ...rest, ...(own && { rules: own }) } as SystemField;
	if (f.kind === 'table') {
		const rows = value as readonly ViewRow[];
		const answered = (columns ?? []).filter((c) => c.kind === 'formula' && !c.formula);
		out.columns = (columns ?? []).map((c): Column => {
			const { offWhy: _, rules, ...rest } = c as Column & { offWhy?: string };
			const own = known(rules, hidden);
			const kind = answered.some((a) => a.id === c.id) ? 'text' : rest.kind;
			return { ...rest, kind, ...(own && { rules: own }) };
		});
		out.value = rows.map(({ id, cells, link }): Row => ({ id, cells, ...(link && { link }) }));
		return out;
	}
	if (f.kind !== 'formula') return { ...out, value: valueOf(f) as FieldData['value'] };
	if (f.formula) return { ...out, value: '' };
	const answer = String(value);
	return NUMBER.test(answer)
		? { ...out, kind: 'number', value: Number(answer) }
		: { ...out, kind: 'text', value: answer };
}

function thingFor(
	t: ViewThing,
	holder: ViewThing | undefined,
	inside: Map<string, ViewThing[]>,
	hidden: string[]
): SystemThing {
	const { id, kind, name, x, y, tabs, spot, picture, size = 1 } = t;
	const holds = (inside.get(id) ?? []).map((h) => thingFor(h, t, inside, hidden));
	// Of a closed thing there is what shows of it from outside.
	const face: SystemField[] = [
		...(picture ? [{ label: 'Picture', kind: 'image' as const, value: picture }] : []),
		...(size > 1 ? [{ label: 'Size', kind: 'number' as const, value: size }] : [])
	];
	const fields = t.inside ? t.fields.map((f) => fieldFor(f, hidden)) : face;
	return {
		id,
		kind,
		name,
		...(x !== undefined && y !== undefined && { at: [x, y] }),
		...(x === undefined && holder?.kind === 'scene' && { off: true }),
		...(t.owner === GM && holder?.owner !== GM && { owner: GM }),
		...(t.seen && t.seen !== 'all' && { seen: 'gm' }),
		...(t.open && { open: t.open === 'all' ? 'all' : 'owner' }),
		...(tabs && { tabs: tabs as SystemThing['tabs'] }),
		...(spot && { spot: spot as SystemThing['spot'] }),
		...(fields.length && { fields }),
		...(holds.length && { holds })
	};
}

/** A thing and all in it, written from what this person is sent, and so with nothing more. */
function writeFor(table: Table, v: Viewer, id: string): SystemThing {
	const { things } = table.view(v.id);
	const inside = new Map<string, ViewThing[]>();
	for (const t of things) if (t.parent) inside.set(t.parent, [...(inside.get(t.parent) ?? []), t]);
	const { tree } = table;
	const hidden = tree
		.all()
		.filter((t) => !tree.sees(v, t))
		.map((t) => t.name.toLowerCase());
	return thingFor(
		things.find((t) => t.id === id)!,
		undefined,
		inside,
		hidden
	);
}

/** The room's clocks that a thing's rules and formulas name. */
function clocksIn(table: Table, v: Viewer, thing: SystemThing): ThingFile['clocks'] {
	const root = table.tree.get(table.about.root);
	const text = JSON.stringify(thing);
	return root.fields
		.filter((f) => f.kind === 'clock' && text.includes(`${root.id}!${f.id}`))
		.filter((f) => table.answers.shows(v, root, f))
		.map((f) => ({ id: `${root.id}!${f.id}`, label: f.label, value: valueOf(f) as number }));
}

function fileFor(table: Table, v: Viewer, t: Thing): AnyFile {
	const { tree, about } = table;
	if (!t.parent && v.gm) return writeSystem(tree, about.dice, about.templates);
	const thing = v.gm ? writeAll(tree, t) : writeFor(table, v, t.id);
	if (!t.parent) return { format: 2, dice: about.dice, room: thing };
	// Where it stood was its holder's.
	const { at: _, off: __, spot: ___, ...rest } = thing;
	const clocks = clocksIn(table, v, rest);
	return { format: 2, dice: about.dice, thing: rest, ...(clocks?.length && { clocks }) };
}

/**
 * Gives the fields of a file's room to this one where it has none of that name. By the names
 * the file's rules know them by, those they are known by here.
 */
function joinFields(table: Table, v: Viewer, fields: { was: string; field: FieldData }[]) {
	const root = table.tree.get(table.about.root);
	const to = new Map<string, string>();
	const added: FieldData[] = [];
	for (const { was, field } of fields) {
		const here = [...root.fields, ...added].find(
			(f) => f.label.toLowerCase() === field.label.toLowerCase()
		);
		if (here) {
			if (table.answers.shows(v, root, here)) to.set(was, `${root.id}!${here.id}`);
			continue;
		}
		if (!table.tree.edits(v, root)) continue;
		if (root.fields.length + added.length >= LIMITS.fields)
			throw new TableError(say('A thing holds at most {n} fields.', { n: LIMITS.fields }));
		const id = [...root.fields, ...added].some((f) => f.id === field.id) ? newId() : field.id;
		to.set(was, `${root.id}!${id}`);
		added.push({ ...field, id });
	}
	return { to, added };
}

/** What a player brings is theirs: nothing in a file makes it the GM's, or hides it from them. */
function owned(v: Viewer, t: ThingData): ThingData {
	if (v.gm) return t;
	const { owner: _, lead: __, ...rest } = t;
	return {
		...rest,
		...(t.seen && { seen: [v.id] }),
		...(t.open && t.open !== 'all' && { open: [v.id] })
	};
}

/** The templates of names this room has none of. Whether there were any. */
function joinTemplates(table: Table, given: Template[], to: ReadonlyMap<string, string>): boolean {
	const names = new Set((table.about.templates ?? []).map((x) => x.thing.name));
	const more = given.filter((x) => !names.has(x.thing.name));
	if (!more.length) return false;
	const linked = (t: SystemThing): SystemThing => ({
		...t,
		...(Array.isArray(t.fields) && {
			fields: t.fields.map((f) => {
				const { value: _, ...rest } = refer({ value: '', ...f } as FieldData, to);
				return f.value === undefined ? rest : { ...rest, value: f.value };
			})
		}),
		...(t.holds && { holds: t.holds.map(linked) })
	});
	const all = [
		...((table.about.templates ?? []) as Template[]),
		...more.map((x) => ({ ...x, thing: linked(x.thing) }))
	];
	table.editAbout().templates = checkTemplates(all);
	return true;
}

const NAMED = 3;
/** The things of a list that this reader sees, by name. */
function listed(names: string[]): Words {
	const [a, b, c] = names;
	if (names.length === 1) return a;
	if (names.length === 2) return say('{a} and {b}', { a, b });
	if (names.length === NAMED) return say('{a}, {b} and {c}', { a, b, c });
	return say('{a}, {b} and {n} more', { a, b, n: names.length - 2 });
}

const bytes = (o: unknown) => new TextEncoder().encode(JSON.stringify(o)).length;

export const files = {
	/** The room, or one thing with all it holds, as this person may see it. */
	export(table: Table, v: Viewer, m: { id?: string }): Result {
		const t = table.seen(v, m.id ?? table.about.root);
		if (!table.tree.opens(v, t))
			throw new TableError(say("You can't look inside {thing}.", { thing: t.name }));
		const json = JSON.stringify(fileFor(table, v, t), null, '\t');
		return { reply: { t: 'file', name: t.name, json } };
	},

	/**
	 * Adds what a file holds to a thing of this person's, and what belongs to the file's room to
	 * this one. The file comes as an object, so that its formulas are signed as any others are.
	 */
	addFile(table: Table, v: Viewer, m: { to: string; file: AnyFile }): Result {
		const { tree } = table;
		const to = table.edited(v, m.to);
		const { things, fields, templates } = readBrought(m.file);
		const { to: clocks, added } = joinFields(table, v, fields);
		const more = things.map((all) =>
			all.map((t) => owned(v, { ...t, fields: t.fields.map((f) => refer(answerless(f), clocks)) }))
		);
		// Kept whole in one row of the log, or it could not be taken back.
		if (bytes([more, templates]) > LIMITS.row * 0.9)
			throw new TableError(say('That is too much to add to a room at once.'));
		const made = more.map(([top, ...inside]) => tree.graft([top, ...inside], to));
		const root = tree.get(table.about.root);
		if (added.length) tree.edit(root).fields.push(...added.map(answerless));
		const kept = v.gm && joinTemplates(table, templates, clocks);
		if (!made.length && !added.length && !kept)
			throw new TableError(say('There is nothing in that file to add.'));
		const where = tree.get(to.id);
		return {
			...(made.length && { reply: { t: 'made', id: made[0].id, named: true } }),
			log: table.tell(v, (r) => {
				const names = made.filter((t) => tree.sees(r, t)).map((t) => t.name);
				if (!names.length) {
					// Clocks and templates alone are for those who may see the room change.
					return !made.length && r.gm ? say('adds what a file holds to the room') : undefined;
				}
				const what = listed(names);
				return tree.sees(r, where)
					? say('adds {what} from a file to {where}', { what, where: where.name })
					: say('adds {what} from a file', { what });
			})
		};
	}
};

/** A formula's answer is worked out where it lands. */
function answerless(f: FieldData): FieldData {
	return f.kind === 'formula' ? { ...f, value: '' } : f;
}
