// What is done to a field but typing into it: how it is set up, and presses on kinds whose
// value two people may change at once, such as one box of a track each.
import { tagsIn } from 'engine/doc';
import { labelOf, valueOf, type Field, type FieldKind, type Values } from '../fields';
import { shownTo } from '../formulas';
import { KIND, KIND_NAME } from '../kinds';
import { MOST_BOXES } from '../kinds/track';
import { leaveTree } from '../kinds/tree';
import { readNumber } from '../kinds/typed';
import { cleanText, TableError } from '../limits';
import { say } from '../say';
import type { Result, Table } from '../table';
import type { Thing, Viewer } from '../tree';
import { change, editField, fieldOn, freeLabel, inside, pickable } from './fields';

/** Which field a message is about. */
export interface On {
	id: string;
	field: string;
}

/** A field that must still be of this kind: someone may have changed it since the press. */
export function fieldOfKind<K extends FieldKind>(
	table: Table,
	v: Viewer,
	m: On,
	kind: K
): [Thing, Field, Values[K]] {
	const [thing, f] = fieldOn(table, v, m.id, m.field);
	if (f.kind !== kind)
		throw new TableError(
			say('{field} is of another kind now: {kind}.', {
				field: labelOf(f),
				kind: say(KIND_NAME[f.kind])
			})
		);
	return [thing, f, valueOf(f) as Values[K]];
}

export const kinds = {
	renameField(table: Table, v: Viewer, m: On & { text: string }): Result {
		const [thing, was] = fieldOn(table, v, m.id, m.field);
		const label = freeLabel(thing, m.text, was.id);
		if (label === was.label) return {};
		const saw = shownTo(table, thing, was);
		const t = table.tree.edit(thing);
		editField(t, was.id).label = label;
		const line = say('{was} is now {now}', { was: labelOf(was), now: labelOf({ label }) });
		return inside(table, v, t, was.id, line, saw);
	},

	/** Its value stays as it is, so that changing the kind back brings it back. */
	fieldKind(table: Table, v: Viewer, m: On & { kind: FieldKind }): Result {
		const [thing, was] = fieldOn(table, v, m.id, m.field);
		const kind = pickable(m.kind);
		const { answers } = table;
		if (kind === was.kind) return {};
		const t = table.tree.edit(thing);
		const f = Object.assign(editField(t, was.id), { kind });
		if (was.kind === 'tree') leaveTree(answers, v, thing, was, f);
		if (kind === 'table' && !f.columns) Object.assign(f, KIND.table.start!(''));
		const names = {
			field: labelOf(was),
			was: say(KIND_NAME[was.kind]),
			now: say(KIND_NAME[kind])
		};
		return inside(table, v, t, was.id, say('{field} changes from {was} to {now}', names));
	},

	/** Whether a number with a most shows its bar. Only its looks, so the log says nothing. */
	bar(table: Table, v: Viewer, m: On & { on: boolean }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'resource');
		const f = editField(table.tree.edit(thing), was.id);
		if (m.on) delete f.bar;
		else f.bar = false;
		return {};
	},

	/** What a choice offers, one a line. */
	choices(table: Table, v: Viewer, m: On & { text: string }): Result {
		const [thing, was] = fieldOfKind(table, v, m, 'choice');
		const lines = cleanText(m.text).split(/\r?\n/);
		const choices = [...new Set(lines.map((s) => s.trim()).filter(Boolean))];
		if (!choices.length && !was.choices) return {};
		return change(table, v, thing, was, { choices });
	},

	tick(table: Table, v: Viewer, m: On & { box: number; on: boolean }): Result {
		const [thing, f, boxes] = fieldOfKind(table, v, m, 'track');
		if (!Number.isInteger(m.box) || !(m.box in boxes)) throw new TableError(say('That is gone.'));
		const value = boxes.map((on, i) => (i === m.box ? !!m.on : on));
		return change(table, v, thing, f, { value });
	},

	/** How many boxes there are, typed as a number is: 6, or +1. */
	boxes(table: Table, v: Viewer, m: On & { text: string }): Result {
		const [thing, f, boxes] = fieldOfKind(table, v, m, 'track');
		const to = readNumber(cleanText(m.text), boxes.length);
		if (!to) throw new TableError(say('Type how many boxes: 6, or +1.'));
		const length = Math.min(MOST_BOXES, Math.max(1, Math.round(to.n)));
		return change(table, v, thing, f, {
			value: Array.from({ length }, (_, i) => boxes[i] ?? false)
		});
	},

	/** Adds each tag typed that isn't there yet. */
	tag(table: Table, v: Viewer, m: On & { text: string }): Result {
		const [thing, f, tags] = fieldOfKind(table, v, m, 'tags');
		const value = [...new Set([...tags, ...tagsIn(cleanText(m.text))])];
		cleanText(value.join());
		return change(table, v, thing, f, { value });
	},

	untag(table: Table, v: Viewer, m: On & { tag: string }): Result {
		const [thing, f, tags] = fieldOfKind(table, v, m, 'tags');
		return change(table, v, thing, f, { value: tags.filter((x) => x !== m.tag) });
	}
};
