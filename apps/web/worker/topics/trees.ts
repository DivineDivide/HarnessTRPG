// A tree field: the table whose rows it draws, where each of them hangs, and which one is picked.
// Whoever may not read that table is told nothing of it, by a line of the log or by a refusal.
import type { Row } from 'engine/doc';
import { canHang } from 'engine/map';
import { labelOf, type Fixed } from '../fields';
import { drawn, rowsIn, tableOf } from '../kinds/tree';
import { TableError } from '../limits';
import { joined, play } from '../play';
import { link, say, type Words } from '../say';
import type { Result, Table } from '../table';
import type { Viewer } from '../tree';
import { editField } from './fields';
import { fieldOfKind, type On } from './kinds';
import { called, tables, tell } from './tables';

type OnRow = On & { row: string };

const gone = () => new TableError(say('That is gone.'));

/** A tree of this person's to change, and its table, which they must be able to read. */
function treeOn(table: Table, v: Viewer, m: On) {
	const [thing, f] = fieldOfKind(table, v, m, 'tree');
	const { answers } = table;
	const at = tableOf(answers, thing, f, [v]);
	if (!at) throw new TableError(say("The table it draws on isn't there any more."));
	const name = (r: Fixed<Row>, reader: Viewer) =>
		called({ answers, t: at[0], f: at[1], r }, reader);
	const find = (id: string) => rowsIn(at).find((r) => r.id === id);
	return { thing, f, at, find, name };
}

/** Who is told of a tree's rows as things stand now. */
function readers(table: Table, m: On): (r: Viewer) => boolean {
	const { answers, tree } = table;
	const t = tree.get(m.id);
	const f = t.fields.find((x) => x.id === m.field)!;
	return (r) => answers.shows(r, t, f) && !!tableOf(answers, t, f, [r]);
}

export const trees = {
	/** The table whose rows it draws; blank for none. */
	treeFrom(table: Table, v: Viewer, m: On & { from: string }): Result {
		const [thing, { id: field }] = fieldOfKind(table, v, m, 'tree');
		const result = tables.drawFrom(table, v, { id: m.id, field, from: m.from });
		// There before any row hangs, so that two people who hang one each change two things.
		if (m.from) editField(table.tree.edit(thing), field).parents ??= {};
		return result;
	},

	/** Hangs a row below another, or at the root when that is blank; null takes it off the tree. */
	hang(table: Table, v: Viewer, m: OnRow & { parent: string | null }): Result {
		const { thing, f, at, find, name } = treeOn(table, v, m);
		const { parents } = drawn(table.answers, v, at, f);
		const { parent } = m;
		const row = find(m.row);
		const above = parent ? find(parent) : undefined;
		if (!row || (parent !== null && parent !== '' && !(above && Object.hasOwn(parents, parent))))
			throw gone();
		if ((parents[row.id] ?? null) === parent) return {};
		if (parent !== null && !canHang(parents, row.id, parent || null))
			throw new TableError(say("{row} can't hang below itself.", { row: name(row, v) }));
		const own = editField(table.tree.edit(thing), f.id);
		own.parents ??= {};
		if (parent === null) delete own.parents[row.id];
		else own.parents[row.id] = parent;
		const may = readers(table, m);
		return tell(table, v, thing, (r) => {
			if (!may(r)) return undefined;
			const at = { field: labelOf(f), row: name(row, r) };
			if (above)
				return say('{field}: {row} hangs from {parent}', { ...at, parent: name(above, r) });
			return parent === null
				? say('{field}: {row} is off the tree', at)
				: say('{field}: {row} is a root', at);
		});
	},

	/** Picks a row, or none when it is blank, and plays the rules that hear the tree pressed. */
	node(table: Table, v: Viewer, m: OnRow): Result {
		const { thing, f, find, name } = treeOn(table, v, m);
		const was = find(f.value as string);
		const now = find(m.row);
		if (!now && m.row !== '') throw gone();
		if (was === now) return {};
		const before = readers(table, m);
		const did = play(table, v, { press: { character: thing.id, field: f.id, row: m.row } });
		const after = readers(table, m);
		const field = labelOf(f);
		const line = (r: Viewer): Words => {
			const called = (x?: Fixed<Row>) => (x ? name(x, r) : '—');
			const text = did.failed
				? say('{press} changed nothing', { press: field })
				: say('{field} {was} → {now}', { field, was: called(was), now: called(now) });
			// Alice picking on Alice needs saying once.
			return thing.name === table.nameOf(v.id)
				? text
				: say('{thing}: {text}', { thing: link(thing), text });
		};
		const log = table.tell(v, (r) => {
			const rules = did.line(r);
			// One that a rule stopped is news only to those who may know of that rule.
			if (!before(r) || !after(r) || (did.failed && !rules)) return rules;
			return rules ? joined([line(r), rules]) : line(r);
		});
		if (did.failed) return { log, reply: { t: 'error', message: did.line(v)! } };
		return { log, pressed: true };
	}
};
