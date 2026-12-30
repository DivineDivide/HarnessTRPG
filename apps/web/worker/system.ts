// A system is a saved table: one JSON file of nested things, with no people in it.
import type { Column, Row, Rule } from 'engine/doc';
import { ImportError, validate } from 'engine/io';
import { onSheet, type Box } from 'engine/layout';
import {
	blankOf,
	FIELD_KINDS,
	fieldOf,
	holdsFit,
	SETTINGS,
	valueOf,
	type Field,
	type FieldData,
	type Fixed,
	type Tab
} from './fields';
import { drawn, onlyTable, wrongIn, wrongRules } from './kinds/table';
import { isPicture } from './kinds/typed';
import { cleanLabel, cleanName, cleanText, LIMITS, TableError } from './limits';
import { DICE_RULES, type DiceRules } from './protocol';
import { rowsOf } from './rows';
import { phrases, say, type Said } from './say';
import { asDoc, signed } from './sheet';
import type { Spot } from './spots';
import { GM, KINDS, newId, refer, Tree, type Kind, type Thing, type ThingData } from './tree';

/** A field written out. Its id is needed only where a formula or a rule names it. */
export type SystemField = Omit<FieldData, 'id' | 'value'> &
	Partial<Pick<FieldData, 'id' | 'value'>>;

export interface SystemThing {
	/** Needed only where a formula or a rule names it, as `id!field`. */
	id?: string;
	kind: Kind;
	name: string;
	at?: [number, number];
	/** In a scene but off its map. */
	off?: true;
	/** Kept for the GM: a player may not take it. */
	owner?: typeof GM;
	/** Only the GM sees it is there. */
	seen?: 'gm';
	open?: 'all' | 'owner';
	/** Of a scene: anyone may move the group to it and to the scenes inside it. */
	lead?: 'all';
	tabs?: Tab[];
	/** Its place on its holder's sheet. */
	spot?: Spot;
	/** Either each field in full, or by name: a number, a text, or [12, 15] for 12 of 15. */
	fields?: SystemField[] | Record<string, string | number | [number, number]>;
	holds?: SystemThing[];
}

export interface SystemFile {
	/** 2 since fields have kinds. 1 is read the same way, and only ever had fields by name. */
	format: 1 | 2;
	dice: DiceRules;
	room: SystemThing;
	/** Characters to start new ones from. One made in a room has no values; a file may give some. */
	templates?: SystemThing[];
}

/** One thing with all it holds, to add to a room that is open. It is no room of its own. */
export interface ThingFile {
	format: 2;
	/** What its Moves roll by. */
	dice?: DiceRules;
	thing: SystemThing;
	/** Clocks of its room that its rules or formulas name, each by the id they use. */
	clocks?: { id: string; label: string; value: number }[];
}

/** What a page takes out of a room. */
export type AnyFile = SystemFile | ThingFile;

/** A character's shape that new ones start from. */
export interface Template {
	id: string;
	thing: SystemThing;
}

/** A formula in a file reads all the GM may if it starts with {GM}, or else what its owner may. */
const unnamed = (stored: string) => (signed(stored).by === GM ? stored : signed(stored).text);

const unnamedRule = ({ id, when, if: only, then }: Rule): Rule => ({
	id,
	when,
	...(only && { if: unnamed(only) }),
	then: then.map(unnamed)
});

const unsignedIn = <T extends { formula?: string; showIf?: string; from?: string; rules?: Rule[] }>(
	o: T
): T => ({
	...o,
	...(o.rules && { rules: o.rules.map(unnamedRule) }),
	...(o.formula && { formula: unnamed(o.formula) }),
	...(o.showIf && { showIf: unnamed(o.showIf) }),
	...(o.from && { from: unnamed(o.from) })
});

const unlinked = (r: Fixed<Row>) =>
	r.link ? { ...r, link: { ...r.link, table: unnamed(r.link.table) } } : r;

function writeOne(t: Thing): SystemThing & { fields?: SystemField[] } {
	return {
		id: t.id,
		kind: t.kind,
		name: t.name,
		...(t.x !== undefined && t.y !== undefined && { at: [t.x, t.y] }),
		...(t.owner === GM && { owner: GM }),
		...(t.seen && { seen: 'gm' }),
		...(t.open && { open: t.open === 'all' ? 'all' : 'owner' }),
		...(t.lead === 'all' && { lead: 'all' }),
		...(t.tabs && { tabs: t.tabs as Tab[] }),
		...(t.spot && { spot: t.spot as Spot }),
		...(t.fields.length && {
			fields: t.fields.map((f) => ({
				...unsignedIn(f as FieldData),
				...(f.columns && { columns: f.columns.map((c) => unsignedIn(c as Column)) }),
				value: (f.kind === 'table' ? rowsOf(f).map(unlinked) : valueOf(f)) as never
			}))
		})
	};
}

export function writeAll(tree: Tree, t: Thing): SystemThing {
	const holds = tree.children(t.id).map((x) => writeAll(tree, x));
	const off = t.x === undefined && t.parent && tree.find(t.parent)?.kind === 'scene';
	return { ...writeOne(t), ...(off && { off: true }), ...(holds.length && { holds }) };
}

/** Named people stay behind: what only they could see goes back to the GM. */
export function writeSystem(
	tree: Tree,
	dice: DiceRules,
	templates: Fixed<Template[]> = []
): SystemFile {
	return {
		format: 2,
		dice,
		room: writeAll(tree, tree.get(tree.rootId)),
		...(templates.length && { templates: templates.map((t) => t.thing as SystemThing) })
	};
}

/**
 * A character without its values. Its Moves come along whole, since their dice are how it
 * plays, and of the rest only what stands on its sheet, empty.
 */
export function shapeOf(tree: Tree, t: Thing): SystemThing {
	const empty = (x: Thing) => {
		const { fields, ...rest } = writeOne(x);
		const blank = fields?.map(({ value, ...f }) =>
			// How many boxes a track has is its shape.
			f.kind === 'track' ? { ...f, value: (value as boolean[]).map(() => false) } : f
		);
		return { ...rest, ...(blank && { fields: blank }) };
	};
	const { id, kind, name, tabs, fields } = empty(t);
	const holds = tree
		.children(t.id)
		.filter((x) => x.kind === 'move' || x.spot)
		.map((x) => (x.kind === 'move' ? writeAll(tree, x) : empty(x)));
	return {
		id,
		kind,
		name,
		...(tabs && { tabs }),
		...(fields && { fields }),
		...(holds.length && { holds })
	};
}

export const ID = /^[\w-]{1,64}$/;
type Refuse = (where: string, why: Said) => never;

/** What is said of a place on a sheet, by a held thing or by a field among its settings. */
function spotIn(o: Record<string, unknown>, where: string, refuse: Refuse): Partial<Spot> {
	const { tab, box, bind } = o;
	const words = [tab, bind].every((s) => s === undefined || (typeof s === 'string' && ID.test(s)));
	const b = box as Box | undefined;
	const numbers = !b || [b.x, b.y, b.w, b.h, b.z ?? 0].every(Number.isFinite);
	if (!words || !numbers) refuse(where, say('has a place that is none'));
	return {
		...(tab !== undefined && { tab: tab as string }),
		...(b && { box: onSheet(b) }),
		...(bind !== undefined && { bind: bind as string })
	};
}

export const MOST_TABS = 20;

export function cleanTab(name: unknown): string {
	if (typeof name !== 'string' || !name.trim()) throw new TableError(say('A tab needs a name.'));
	return name.trim().slice(0, LIMITS.label);
}

function tabsIn(tabs: unknown, where: string, refuse: Refuse): Tab[] {
	const ok =
		Array.isArray(tabs) &&
		tabs.length <= MOST_TABS &&
		tabs.every((t) => typeof t?.id === 'string' && ID.test(t.id)) &&
		new Set(tabs.map((t) => t.id)).size === tabs.length;
	return ok
		? tabs.map((t) => ({ id: t.id, name: cleanTab(t.name) }))
		: refuse(where, say('has bad tabs'));
}

/** A field given by its name alone. */
function plainField(label: string, given: unknown, where: string, refuse: Refuse): FieldData {
	const [n, max] = Array.isArray(given) ? given : [given, 0];
	const ok = typeof n === 'string' ? !Array.isArray(given) : Number.isFinite(n);
	if (!ok || !Number.isFinite(max)) refuse(`${where} ${label}`, say("isn't a number or text"));
	const f = { id: newId(), label: cleanLabel(label) };
	if (Array.isArray(given)) return { ...f, kind: 'resource', value: { cur: n, max } };
	if (typeof n === 'number') return { ...f, kind: 'number', value: n };
	return { ...f, kind: isPicture(f.label) ? 'image' : 'text', value: cleanText(n) };
}

export function fullField(o: Record<string, unknown>, where: string, refuse: Refuse): FieldData {
	const label = cleanLabel(o.label);
	const kind = o.kind as FieldData['kind'];
	if (!FIELD_KINDS.includes(kind))
		refuse(`${where} ${label}`, say('has no such kind: {kind}', { kind: String(o.kind) }));
	if (o.id !== undefined && !(typeof o.id === 'string' && ID.test(o.id)))
		refuse(`${where} ${label}`, say('has an id that is no word'));
	const value = o.value ?? blankOf(kind);
	if (!holdsFit(kind, value)) refuse(`${where} ${label}`, say('holds no {kind}', { kind }));
	if (typeof value === 'string') cleanText(value);
	const wrong = wrongIn(o.columns, kind === 'table' ? (value as Row[]) : []) ?? wrongRules(o.rules);
	if (wrong) refuse(`${where} ${label}`, wrong);
	const kept = SETTINGS.filter((k) => o[k] !== undefined && (k !== 'from' || drawn(o.from)));
	const rows = kind === 'table' ? (value as Row[]) : undefined;
	return {
		id: (o.id as string) ?? newId(),
		label,
		kind,
		...Object.fromEntries(kept.map((k) => [k, o[k]])),
		...spotIn(o, `${where} ${label}`, refuse),
		value: value as FieldData['value'],
		...(rows && onlyTable(o.columns as Column[], rows))
	};
}

/** What a place in a file begins with, before the names of things. */
const TOPS = phrases([
	'the room',
	'the template',
	'a template',
	'the things',
	'the thing',
	'the file',
	'clocks',
	'dice',
	'it holds'
]);

/** Letters of a place that a refusal names: of a deep one, its end. */
const PLACE = 200;
const refuse: Refuse = (where, why) => {
	const top = TOPS.find((x) => where.startsWith(x));
	const at =
		where.length > PLACE
			? `… ${where.slice(-PLACE)}`
			: top
				? say('{top}{inside}', { top: say(top), inside: where.slice(top.length) })
				: where;
	throw new TableError(say("This file can't be opened: {where} {why}.", { where: at, why }));
};
const object = (v: unknown, where: string) =>
	v !== null && typeof v === 'object' && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: refuse(where, say("isn't a thing"));
const list = (v: unknown, where: string): unknown[] =>
	v === undefined ? [] : Array.isArray(v) ? v : refuse(where, say("isn't a list"));

interface Read {
	/** Each before all it holds. */
	things: ThingData[];
	ids: Map<string, string>;
	off: Set<ThingData>;
}

/**
 * Reads one thing, which must be a `top` or else anything but a room, and all it holds, each
 * with an id of its own. What in them names a thing by the id it had follows, as `known` and the
 * ids here say.
 */
function readThings(
	given: unknown,
	where: string,
	top?: Kind,
	known: ReadonlyMap<string, string> = new Map()
): Read {
	const things: ThingData[] = [];
	const ids = new Map<string, string>();
	const off = new Set<ThingData>();
	const read = (v: unknown, where: string, parent?: string): string => {
		if (things.length >= LIMITS.things)
			refuse(where, say('is past {n} things', { n: LIMITS.things }));
		const o = object(v, where);
		const kind = o.kind as Kind;
		if (!KINDS.includes(kind) || (parent || !top ? kind === 'room' : kind !== top))
			refuse(where, say('has the wrong kind: {kind}', { kind: String(o.kind) }));
		const name = cleanName(o.name);
		const t: ThingData = { id: newId(), kind, name, n: things.length, fields: [] };
		if (parent) t.parent = parent;
		if (typeof o.id === 'string') {
			if (!ID.test(o.id) || ids.has(o.id)) refuse(`${where} ${name}`, say('shares its id'));
			ids.set(o.id, t.id);
		}
		if (Array.isArray(o.at)) {
			const [x, y] = o.at;
			if (!Number.isInteger(x) || !Number.isInteger(y))
				refuse(where, say('has a cell of no numbers'));
			Object.assign(t, { x, y });
		}
		if (o.off === true) off.add(t);
		if (o.owner === GM) t.owner = GM;
		if (o.seen === 'gm') t.seen = [];
		if (o.open !== undefined) t.open = o.open === 'all' ? 'all' : [];
		if (o.lead === 'all' && kind === 'scene') t.lead = 'all';
		if (o.tabs !== undefined) t.tabs = tabsIn(o.tabs, `${where} ${name}`, refuse);
		if (o.spot !== undefined) {
			const { tab, box, bind } = spotIn(object(o.spot, where), `${where} ${name}`, refuse);
			if (tab && box) t.spot = { tab, box, ...(bind && { bind }) };
		}
		const fields = Array.isArray(o.fields)
			? o.fields.map((f) => fullField(object(f, `${where} fields`), `${where} › ${name}`, refuse))
			: Object.entries(o.fields === undefined ? {} : object(o.fields, `${where} fields`)).map(
					([label, given]) => plainField(label, given, where, refuse)
				);
		if (fields.length > LIMITS.fields)
			refuse(where, say('has more than {n} fields', { n: LIMITS.fields }));
		for (const f of fields) {
			if (fieldOf(t, f.label))
				refuse(`${where} › ${name}`, say('has two fields named {field}', { field: f.label }));
			if (t.fields.some((x) => x.id === f.id))
				refuse(`${where} › ${name}`, say('has two fields of one id: {id}', { id: f.id }));
			t.fields.push(f);
		}
		things.push(t);
		for (const inner of list(o.holds, `${where} holds`)) read(inner, `${where} › ${name}`, t.id);
		return t.id;
	};
	read(given, where);
	const all = new Map([...known, ...ids]);
	for (const t of things) t.fields = t.fields.map((f: Field) => refer(f, all));
	checkShape(things);
	return { things, ids, off };
}

/** Refuses settings that the engine could not read. */
export function checkShape(things: Thing[]): void {
	try {
		validate(asDoc(things));
	} catch (e) {
		if (e instanceof ImportError) refuse('it holds', e.said as Said);
		throw e;
	}
}

/** What a template's things are once a new character starts from it. */
export const fromTemplate = (t: Fixed<Template>): ThingData[] =>
	readThings(t.thing, 'the template', 'character').things;

export const MOST_TEMPLATES = 50;
/** Letters of all a room's templates: they are stored in one row. */
const MOST_SHAPES = 500_000;

/** Refused once a room holds too many. */
export function checkTemplates(all: Template[]): Template[] {
	if (all.length > MOST_TEMPLATES || JSON.stringify(all).length > MOST_SHAPES)
		throw new TableError(say('There are too many templates: remove one first.'));
	return all;
}

/** Stands what is on a map in its cell, or in the first free one, as the room would. */
function standing({ things, off }: Read): Tree {
	const tree = new Tree(things[0].id, things);
	for (const t of things)
		if (t.parent && tree.get(t.parent).kind === 'scene' && !off.has(t))
			tree.move(t, tree.get(t.parent), t.x === undefined ? undefined : { x: t.x, y: t.y! });
	tree.settle();
	return tree;
}

/** Refuses what is nested past what a program can follow, as only a file by hand can be. */
export function deep<T>(read: () => T): T {
	try {
		return read();
	} catch (e) {
		if (e instanceof RangeError) refuse('the file', say('is nested too deep'));
		throw e;
	}
}

function fileOf(file: unknown): Record<string, unknown> {
	const top = object(file, 'the file');
	if (top.format !== 1 && top.format !== 2) refuse('the file', say("isn't a HarnessTRPG table"));
	return top;
}

function templatesIn(top: Record<string, unknown>, ids: ReadonlyMap<string, string>): Template[] {
	return list(top.templates, 'templates').map((x): Template => {
		const read = readThings(x, 'a template', 'character', ids).things;
		return { id: newId(), thing: writeAll(new Tree(read[0].id, read), read[0]) };
	});
}

/** Reads a file that anyone may have written: what doesn't fit is refused with its place. */
export const readSystem = (file: unknown): { tree: Tree; dice: DiceRules; templates: Template[] } =>
	deep(() => {
		const top = fileOf(file);
		if (top.thing !== undefined && top.room === undefined)
			throw new TableError(say('This file holds one thing: open a room and add it there.'));
		const dice = top.dice as DiceRules;
		if (!Object.hasOwn(DICE_RULES, String(dice)))
			refuse('dice', say('names no rules: {name}', { name: String(dice) }));
		const read = readThings(top.room, 'the room', 'room');
		const templates = checkTemplates(templatesIn(top, read.ids));
		return { tree: standing(read), dice, templates };
	});

/** What a file brings to a room that is open. */
export interface Brought {
	/** Each thing followed by all it holds. */
	things: ThingData[][];
	/** The clocks and other fields of its room, each with the name its rules know it by. */
	fields: { was: string; field: FieldData }[];
	templates: Template[];
}

/** Reads a room's file or one thing's, to add what is in it: checked as `readSystem` does. */
export const readBrought = (file: unknown): Brought =>
	deep(() => {
		const top = fileOf(file);
		const whole = top.thing === undefined;
		const read = whole
			? readThings(top.room, 'the room', 'room')
			: readThings(top.thing, 'the thing');
		const all = standing(read).all();
		const by = new Map(all.map((t) => [t.id, t as ThingData]));
		const things: ThingData[][] = [];
		for (const { id } of read.things) {
			const t = by.get(id)!;
			if (whole ? t.parent === all[0].id : !t.parent) things.push([t]);
			else if (t.parent) things.at(-1)!.push(t);
		}
		const [room] = read.things;
		const fields = whole
			? room.fields.map((f) => ({ was: `${room.id}!${f.id}`, field: f }))
			: list(top.clocks, 'clocks').map((x) => {
					const o = object(x, 'clocks');
					if (typeof o.id !== 'string' || !/^[\w-]{1,64}![\w-]{1,64}$/.test(o.id))
						refuse('clocks', say('have an id that is none'));
					const { label, value } = o;
					const field = fullField({ label, value, kind: 'clock' }, 'clocks', refuse);
					return { was: o.id as string, field };
				});
		return { things, fields, templates: whole ? templatesIn(top, read.ids) : [] };
	});
