// Rules, which stand on the field or column they change. Whoever may change that writes them, and
// each part of one is its writer's, as a formula is: so what it reads and hears is by their rights.
import type { Column, Rule, When } from 'engine/doc';
import { ruled, ruledColumns } from 'engine/rules';
import { engineKind, labelOf, type Field, type FieldData, type Fixed } from '../fields';
import { written } from '../kinds/formula';
import { MOST_LINES, MOST_RULES } from '../kinds/table';
import { isEvent } from '../given';
import { cleanText, TableError } from '../limits';
import { hearable } from '../play';
import { columnsOf } from '../rows';
import { link, say } from '../say';
import { signed, sign } from '../sheet';
import type { Result, Table } from '../table';
import { newId, type Thing, type Viewer } from '../tree';
import { editField, fieldOn } from './fields';
import type { On } from './kinds';

/** On a field, or on a column of a table. */
type OnRules = On & { column?: string };
type OnRule = OnRules & { rule: string };

const gone = () => new TableError(say('That is gone.'));

/** The field, or its column, that holds the rules a message is about. */
function holder(table: Table, v: Viewer, m: OnRules) {
	const [thing, field] = fieldOn(table, v, m.id, m.field);
	const column =
		m.column === undefined ? undefined : columnsOf(field).find((c) => c.id === m.column);
	if (m.column !== undefined && (!column || field.kind !== 'table')) throw gone();
	const takes = column
		? ruledColumns.includes(column.kind)
		: ruled.includes(engineKind(field.kind));
	const label = column?.name ?? labelOf(field);
	if (!takes || field.kind === 'clock')
		throw new TableError(say('{field} takes no rules.', { field: label }));
	return { thing, field, column, rules: (column ?? field).rules ?? [] };
}

/** Changes the rules there. How a thing works is told to those who may change it, and no one else. */
function editRules(
	table: Table,
	v: Viewer,
	{ thing, field, column }: { thing: Thing; field: Field; column?: Fixed<Column> },
	to: (rules: Rule[]) => Rule[]
): Result {
	const f = editField(table.tree.edit(thing), field.id);
	const on: Pick<FieldData, 'rules'> = column ? f.columns!.find((c) => c.id === column.id)! : f;
	const was = JSON.stringify(on.rules ?? []);
	const rules = to(structuredClone(on.rules ?? []));
	if (JSON.stringify(rules) === was) return {};
	if (rules.length) on.rules = rules;
	else delete on.rules;
	const line = say('{thing}: the rules of {field} changed', {
		thing: link(thing),
		field: [labelOf(field), column?.name].filter(Boolean).join(': ')
	});
	return { log: table.tell(v, (r) => (table.tree.edits(r, thing) ? line : undefined)) };
}

/** What a rule is to hear, once its writer may know of it. What isn't there is refused alike. */
function heardBy(table: Table, v: Viewer, thing: Thing, given: unknown): When {
	const [[key, id], more] = Object.entries((given as object) ?? {}).concat([['', '']]);
	if (typeof id !== 'string' || !/^(press|tick)$/.test(key) || more[0]) throw gone();
	// A button in a row of this thing is known by its column alone, and then runs that row's.
	const own = key === 'press' && id.startsWith(`${thing.id}!`) && id.slice(thing.id.length + 1);
	const when = { [key]: own && !isEvent(own) ? own : id } as When;
	if (!hearable(table, thing, when)(v)) throw gone();
	return when;
}

function editRule(table: Table, v: Viewer, m: OnRule, to: (r: Rule, at: Thing) => void): Result {
	const at = holder(table, v, m);
	if (!at.rules.some((r) => r.id === m.rule)) throw gone();
	return editRules(table, v, at, (rules) => {
		to(
			rules.find((r) => r.id === m.rule)!,
			at.thing
		);
		return rules;
	});
}

/**
 * A rule whose cause or condition is changed is all its changer's, or a player could have the
 * GM's lines run when they like. The GM leaves the rest whose it was, so that no line a player
 * wrote comes to read what the GM may.
 */
function takeOver(v: Viewer, r: Rule): void {
	if (v.gm) return;
	const mine = (part: string) => sign(v, signed(part).text);
	if (r.if) r.if = mine(r.if);
	r.then = r.then.map(mine);
}

export const rules = {
	addRule(table: Table, v: Viewer, m: OnRules & { when: When }): Result {
		const at = holder(table, v, m);
		if (at.rules.length >= MOST_RULES)
			throw new TableError(say('A field holds at most {n} rules.', { n: MOST_RULES }));
		const when = heardBy(table, v, at.thing, m.when);
		return editRules(table, v, at, (all) => [...all, { id: newId(), when, then: [] }]);
	},

	removeRule(table: Table, v: Viewer, m: OnRule): Result {
		const at = holder(table, v, m);
		if (!at.rules.some((r) => r.id === m.rule)) throw gone();
		return editRules(table, v, at, (all) => all.filter((r) => r.id !== m.rule));
	},

	ruleWhen(table: Table, v: Viewer, m: OnRule & { when: When }): Result {
		return editRule(table, v, m, (r, thing) => {
			const when = heardBy(table, v, thing, m.when);
			if (JSON.stringify(when) === JSON.stringify(r.when)) return;
			r.when = when;
			takeOver(v, r);
		});
	},

	/**
	 * Its condition, or with `line` what it does there: one past the last is a new line, and a
	 * blank one goes.
	 */
	ruleText(table: Table, v: Viewer, m: OnRule & { line?: number; text: string }): Result {
		const { column, field } = holder(table, v, m);
		return editRule(table, v, m, (r, thing) => {
			const row = column ? columnsOf(field) : [];
			const read = (was: string | undefined, part: 'if' | 'then') =>
				written(cleanText(m.text), { table, v, thing }, was, row, part);
			if (m.line === undefined) {
				const text = read(r.if, 'if');
				if (text === (r.if ?? '')) return;
				delete r.if;
				takeOver(v, r);
				if (text) r.if = text;
				return;
			}
			if (!Number.isInteger(m.line) || m.line < 0 || m.line > r.then.length) throw gone();
			if (m.line >= MOST_LINES)
				throw new TableError(say('A rule has at most {n} lines.', { n: MOST_LINES }));
			const text = read(r.then[m.line], 'then');
			r.then.splice(m.line, 1, ...(text ? [text] : []));
		});
	}
};
