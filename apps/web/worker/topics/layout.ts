// Arranging a sheet: its tabs, and where its fields and what it holds stand on them. The first
// change to a sheet nobody has arranged lays out the rest of it too, as one step.
import { uniqueLabel } from 'engine/doc';
import { onSheet, type Box } from 'engine/layout';
import type { FieldData, Tab } from '../fields';
import { cleanName, LIMITS, TableError } from '../limits';
import { say, type Words } from '../say';
import { laidOut, spotOn, type Spot } from '../spots';
import {
	checkShape,
	checkTemplates,
	cleanTab,
	fromTemplate,
	fullField,
	ID,
	MOST_TABS,
	shapeOf,
	type Template
} from '../system';
import type { Result, Table } from '../table';
import { newId, type Thing, type ThingData, type Viewer } from '../tree';
import { editField, fieldOn, freeLabel } from './fields';

/** What to change of a field's place, or of a held thing's. What is left out stays as it is. */
export interface Put {
	id: string;
	tab?: string;
	box?: Partial<Box>;
	/** Null frees it from what it was bound with. */
	bind?: string | null;
	hideLabel?: boolean;
}

const gone = () => new TableError(say('That is gone.'));
const wrong = () => new TableError(say("That can't stand on a sheet."));

function sheetOn(table: Table, v: Viewer, id: string): ThingData {
	const t = table.tree.edit(table.edited(v, id));
	return Object.assign(t, laidOut(t));
}

function tabOn(t: ThingData, id: string): Tab {
	const tab = t.tabs!.find((x) => x.id === id);
	if (!tab) throw gone();
	return tab;
}

const listed = <T>(v: T[]): T[] => {
	if (!Array.isArray(v) || !v.length || v.length > LIMITS.things) throw wrong();
	return v;
};

/** The place after a change, checked as anyone may have written it. */
function moved(t: ThingData, was: Partial<Spot>, m: Put): Spot {
	const tab = m.tab ?? was.tab;
	const box = { ...was.box, ...m.box } as Box;
	const bind = m.bind === undefined ? was.bind : m.bind;
	if (!tab || !t.tabs!.some((x) => x.id === tab)) throw gone();
	if (![box.x, box.y, box.w, box.h].every(Number.isFinite)) throw wrong();
	if (box.z !== undefined && !Number.isSafeInteger(box.z)) throw wrong();
	if (bind != null && !(typeof bind === 'string' && ID.test(bind))) throw wrong();
	return { tab, box: onSheet(box), ...(bind && { bind }) };
}

/** What this person sees in it, since nobody may learn of the rest. */
const heldBy = (table: Table, v: Viewer, t: Thing) =>
	table.tree.children(t.id).filter((x) => table.tree.sees(v, x));

/** A line for those who may change the thing: a field hidden by its condition is news to others. */
function toEditors(table: Table, v: Viewer, t: Thing, text: Words): Result {
	// Alice changing Alice needs saying once.
	const line =
		t.name === table.nameOf(v.id) ? text : say('{thing}: {text}', { thing: t.name, text });
	return { log: table.tell(v, (r) => (table.tree.edits(r, t) ? line : undefined)) };
}

export const layout = {
	/** Moves, sizes, layers, binds, or puts on the sheet what is not on it yet. */
	place(table: Table, v: Viewer, m: { id: string; at: Put[] }): Result {
		const t = sheetOn(table, v, m.id);
		const held = heldBy(table, v, t);
		// What someone removed meanwhile is passed over: the rest of a drag still lands.
		let landed = false;
		for (const put of listed(m.at)) {
			const f = t.fields.find((x) => x.id === put?.id);
			const x = f ? undefined : held.find((h) => h.id === put?.id);
			if (!f && !x) continue;
			landed = true;
			if (f) {
				const { bind, ...at } = moved(t, f, put);
				Object.assign(f, at);
				if (bind) f.bind = bind;
				else delete f.bind;
				if (put.hideLabel === true) f.hideLabel = true;
				else if (put.hideLabel === false) delete f.hideLabel;
			} else {
				const thing = table.tree.edit(table.edited(v, x!.id));
				thing.spot = moved(t, thing.spot ?? {}, put);
			}
		}
		if (!landed) throw gone();
		return {};
	},

	/** Fields new to the sheet, whole: one of a kind just picked, or a copied group. */
	addFields(table: Table, v: Viewer, m: { id: string; fields: FieldData[] }): Result {
		const t = sheetOn(table, v, m.id);
		const given = listed(m.fields);
		if (t.fields.length + given.length > LIMITS.fields)
			throw new TableError(say('A thing holds at most {n} fields.', { n: LIMITS.fields }));
		const names = given.map((x) => {
			if (typeof x !== 'object' || !x) throw wrong();
			const f = fullField(x as unknown as Record<string, unknown>, '', () => {
				throw wrong();
			});
			if (!spotOn(t, f) || t.fields.some((y) => y.id === f.id)) throw wrong();
			if (f.kind === 'formula') f.value = '';
			// A number after it must not carry it past the longest name.
			const label = uniqueLabel(f.label, t.fields);
			f.label =
				label === f.label ? label : uniqueLabel(f.label.slice(0, LIMITS.label - 4), t.fields);
			t.fields.push(f);
			return f.label;
		});
		checkShape([t]);
		return toEditors(table, v, t, say('{fields} added', { fields: names.join(', ') }));
	},

	renameField(table: Table, v: Viewer, m: { id: string; field: string; text: string }): Result {
		const [thing, was] = fieldOn(table, v, m.id, m.field);
		const label = freeLabel(thing, m.text, was.id);
		if (label === was.label) return {};
		editField(table.tree.edit(thing), was.id).label = label;
		return toEditors(table, v, thing, say('{was} is now {now}', { was: was.label, now: label }));
	},

	/** Removes fields, and takes held things off the sheet. */
	clear(table: Table, v: Viewer, m: { id: string; ids: string[] }): Result {
		const t = sheetOn(table, v, m.id);
		const ids = new Set(listed(m.ids));
		const fields = t.fields.filter((f) => ids.has(f.id));
		const held = heldBy(table, v, t).filter((x) => x.spot && ids.has(x.id));
		if (!fields.length && !held.length) throw gone();
		t.fields = t.fields.filter((f) => !ids.has(f.id));
		for (const x of held) delete table.tree.edit(table.edited(v, x.id)).spot;
		if (!fields.length) return {};
		const names = fields.map((f) => f.label).join(', ');
		return toEditors(table, v, t, say('{fields} removed', { fields: names }));
	},

	/** Its id comes from the page, which can then show it at once. */
	addTab(table: Table, v: Viewer, m: { id: string; tab: string; name: string }): Result {
		const t = sheetOn(table, v, m.id);
		if (typeof m.tab !== 'string' || !ID.test(m.tab) || t.tabs!.some((x) => x.id === m.tab))
			throw wrong();
		if (t.tabs!.length >= MOST_TABS)
			throw new TableError(say('A sheet has at most {n} tabs.', { n: MOST_TABS }));
		t.tabs!.push({ id: m.tab, name: cleanTab(m.name) });
		return {};
	},

	renameTab(table: Table, v: Viewer, m: { id: string; tab: string; name: string }): Result {
		tabOn(sheetOn(table, v, m.id), m.tab).name = cleanTab(m.name);
		return {};
	},

	/** Puts a tab before the one that stands at `to`, counted without it. */
	moveTab(table: Table, v: Viewer, m: { id: string; tab: string; to: number }): Result {
		const t = sheetOn(table, v, m.id);
		const tab = tabOn(t, m.tab);
		if (!Number.isInteger(m.to)) throw wrong();
		const rest = t.tabs!.filter((x) => x !== tab);
		rest.splice(Math.max(0, m.to), 0, tab);
		t.tabs = rest;
		return {};
	},

	removeTab(table: Table, v: Viewer, m: { id: string; tab: string }): Result {
		const t = sheetOn(table, v, m.id);
		const tab = tabOn(t, m.tab);
		if (t.tabs!.length === 1) throw new TableError(say('A sheet keeps one tab.'));
		// Only by what this person sees: a refusal would tell them of a hidden thing on it.
		const on = [...t.fields, ...heldBy(table, v, t).map((x) => x.spot)];
		if (on.some((at) => at?.tab === tab.id && at.box))
			throw new TableError(say('Empty {tab} first: something stands on it.', { tab: tab.name }));
		t.tabs = t.tabs!.filter((x) => x !== tab);
		return {};
	},

	/** Keeps a character's shape to start others from; one of the same name gives way. */
	keepTemplate(table: Table, v: Viewer, m: { id: string; name: string }): Result {
		table.gmOnly(v);
		const t = table.edited(v, m.id);
		if (t.kind !== 'character') throw new TableError(say('Only a character can be a template.'));
		const name = cleanName(m.name);
		const room = table.editAbout();
		const others = (room.templates ?? []).filter((x) => x.thing.name !== name);
		const template: Template = { id: newId(), thing: { ...shapeOf(table.tree, t), name } };
		room.templates = checkTemplates([...others, template]);
		const line = say('keeps {thing} as the template {name}', { thing: t.name, name });
		return { log: table.tell(v, (r) => (r.gm ? line : undefined)) };
	},

	dropTemplate(table: Table, v: Viewer, m: { template: string }): Result {
		table.gmOnly(v);
		const room = table.editAbout();
		const rest = (room.templates ?? []).filter((x) => x.id !== m.template);
		if (rest.length === (room.templates?.length ?? 0)) throw gone();
		if (rest.length) room.templates = rest;
		else delete room.templates;
		return {};
	},

	addFrom(table: Table, v: Viewer, m: { parent: string; template: string }): Result {
		table.gmOnly(v);
		const parent = table.edited(v, m.parent);
		const template = table.about.templates?.find((x) => x.id === m.template);
		if (!template) throw gone();
		const t = table.tree.graft(fromTemplate(template), parent);
		t.name = 'New character';
		const line = say('adds {what} to {where}', { what: say('a character'), where: parent.name });
		return {
			reply: { t: 'made', id: t.id },
			log: table.tell(v, (r) => (table.tree.sees(r, t) ? line : undefined))
		};
	}
};
