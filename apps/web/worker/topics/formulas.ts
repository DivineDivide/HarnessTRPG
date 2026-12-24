import { labelOf } from '../fields';
import { shownTo } from '../formulas';
import { written } from '../kinds/formula';
import { cleanText, TableError } from '../limits';
import { say } from '../say';
import type { Result, Table } from '../table';
import type { Viewer } from '../tree';
import { editField, fieldOn, inside } from './fields';

export const formulas = {
	/**
	 * What a field is worked out from, or a choice's list, or with `showIf` the condition it is
	 * shown under. A blank one takes it away.
	 */
	formula(
		table: Table,
		v: Viewer,
		m: { id: string; field: string; part: 'formula' | 'showIf'; text: string }
	): Result {
		const [thing, was] = fieldOn(table, v, m.id, m.field);
		const { part } = m;
		const takes = part === 'showIf' || (part === 'formula' && /^(formula|choice)$/.test(was.kind));
		if (!takes) throw new TableError(say('{field} takes no formula.', { field: labelOf(was) }));
		const text = written(cleanText(m.text), { table, v, thing }, was[part]);
		if (text === (was[part] ?? '')) return {};
		const saw = shownTo(table, thing, was);
		const t = table.tree.edit(thing);
		const f = editField(t, was.id);
		if (text) f[part] = text;
		else delete f[part];
		return inside(table, v, t, f.id, say('{field} changed', { field: labelOf(f) }), saw);
	}
};
