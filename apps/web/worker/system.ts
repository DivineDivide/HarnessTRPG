// A system is a saved table: one JSON file of nested things, with no people in it.
import { ImportError, validate } from 'engine/io';
import {
	blankOf,
	FIELD_KINDS,
	fieldOf,
	holdsFit,
	SETTINGS,
	valueOf,
	type Field,
	type FieldData,
	type Tab
} from './fields';
import { isPicture } from './kinds/typed';
import { cleanLabel, cleanName, cleanText, LIMITS, TableError } from './limits';
import { DICE_RULES, type DiceRules } from './protocol';
import { say } from './say';
import { asDoc } from './sheet';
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
	/** Either each field in full, or by name: a number, a text, or [12, 15] for 12 of 15. */
	fields?: SystemField[] | Record<string, string | number | [number, number]>;
	holds?: SystemThing[];
}

export interface SystemFile {
	/** 2 since fields have kinds. 1 is read the same way, and only ever had fields by name. */
	format: 1 | 2;
	dice: DiceRules;
	room: SystemThing;
}

/** Named people stay behind: what only they could see goes back to the GM. */
export function writeSystem(tree: Tree, dice: DiceRules): SystemFile {
	const write = (t: Thing): SystemThing => {
		const holds = tree.children(t.id).map(write);
		return {
			id: t.id,
			kind: t.kind,
			name: t.name,
			...(t.x !== undefined && t.y !== undefined && { at: [t.x, t.y] }),
			...(t.x === undefined && tree.find(t.parent!)?.kind === 'scene' && { off: true }),
			...(t.owner === GM && { owner: GM }),
			...(t.seen && { seen: 'gm' }),
			...(t.open && { open: t.open === 'all' ? 'all' : 'owner' }),
			...(t.lead === 'all' && { lead: 'all' }),
			...(t.tabs && { tabs: t.tabs as Tab[] }),
			...(t.fields.length && {
				fields: t.fields.map((f) => ({ ...(f as FieldData), value: valueOf(f) as never }))
			}),
			...(holds.length && { holds })
		};
	};
	return { format: 2, dice, room: write(tree.get(tree.rootId)) };
}

const ID = /^[\w-]{1,64}$/;
type Refuse = (where: string, why: string) => never;

/** A field given by its name alone. */
function plainField(label: string, given: unknown, where: string, refuse: Refuse): FieldData {
	const [n, max] = Array.isArray(given) ? given : [given, 0];
	const ok = typeof n === 'string' ? !Array.isArray(given) : Number.isFinite(n);
	if (!ok || !Number.isFinite(max)) refuse(`${where} ${label}`, "isn't a number or text");
	const f = { id: newId(), label: cleanLabel(label) };
	if (Array.isArray(given)) return { ...f, kind: 'resource', value: { cur: n, max } };
	if (typeof n === 'number') return { ...f, kind: 'number', value: n };
	return { ...f, kind: isPicture(f.label) ? 'image' : 'text', value: cleanText(n) };
}

function fullField(o: Record<string, unknown>, where: string, refuse: Refuse): FieldData {
	const label = cleanLabel(o.label);
	const kind = o.kind as FieldData['kind'];
	if (!FIELD_KINDS.includes(kind)) refuse(`${where} ${label}`, `has no such kind: ${o.kind}`);
	if (o.id !== undefined && !(typeof o.id === 'string' && ID.test(o.id)))
		refuse(`${where} ${label}`, 'has an id that is no word');
	const value = o.value ?? blankOf(kind);
	if (!holdsFit(kind, value)) refuse(`${where} ${label}`, `holds no ${kind}`);
	if (typeof value === 'string') cleanText(value);
	const kept = [...SETTINGS, 'tab', 'box'].filter((k) => o[k] !== undefined).map((k) => [k, o[k]]);
	return {
		id: (o.id as string) ?? newId(),
		label,
		kind,
		...Object.fromEntries(kept),
		value: value as FieldData['value']
	};
}

/** Reads a file that anyone may have written: what doesn't fit is refused with its place. */
export function readSystem(file: unknown): { tree: Tree; dice: DiceRules } {
	const refuse: Refuse = (where, why) => {
		throw new TableError(say("This file can't be opened: {where} {why}.", { where, why }));
	};
	const object = (v: unknown, where: string) =>
		v !== null && typeof v === 'object' && !Array.isArray(v)
			? (v as Record<string, unknown>)
			: refuse(where, "isn't a thing");
	const list = (v: unknown, where: string): unknown[] =>
		v === undefined ? [] : Array.isArray(v) ? v : refuse(where, "isn't a list");

	const top = object(file, 'the file');
	if (top.format !== 1 && top.format !== 2) refuse('the file', "isn't a HarnessTRPG table");
	const dice = top.dice as DiceRules;
	if (!Object.hasOwn(DICE_RULES, String(dice))) refuse('dice', `names no rules: ${String(dice)}`);

	const things: ThingData[] = [];
	const ids = new Map<string, string>();
	const off = new Set<ThingData>();
	const read = (v: unknown, where: string, parent?: string): string => {
		if (things.length >= LIMITS.things) refuse(where, `is past ${LIMITS.things} things`);
		const o = object(v, where);
		const kind = o.kind as Kind;
		if (!KINDS.includes(kind) || (kind === 'room') !== !parent)
			refuse(where, `has the wrong kind: ${String(o.kind)}`);
		const name = cleanName(o.name);
		const t: ThingData = { id: newId(), kind, name, n: things.length, fields: [] };
		if (parent) t.parent = parent;
		if (typeof o.id === 'string') {
			if (!ID.test(o.id) || ids.has(o.id)) refuse(`${where} ${name}`, 'shares its id');
			ids.set(o.id, t.id);
		}
		if (Array.isArray(o.at)) {
			const [x, y] = o.at;
			if (!Number.isInteger(x) || !Number.isInteger(y)) refuse(where, 'has a cell of no numbers');
			Object.assign(t, { x, y });
		}
		if (o.off === true) off.add(t);
		if (o.owner === GM) t.owner = GM;
		if (o.seen === 'gm') t.seen = [];
		if (o.open !== undefined) t.open = o.open === 'all' ? 'all' : [];
		if (o.lead === 'all' && kind === 'scene') t.lead = 'all';
		if (o.tabs !== undefined) t.tabs = o.tabs as Tab[];
		const fields = Array.isArray(o.fields)
			? o.fields.map((f) => fullField(object(f, `${where} fields`), `${where} › ${name}`, refuse))
			: Object.entries(o.fields === undefined ? {} : object(o.fields, `${where} fields`)).map(
					([label, given]) => plainField(label, given, where, refuse)
				);
		if (fields.length > LIMITS.fields) refuse(where, `has more than ${LIMITS.fields} fields`);
		for (const f of fields) {
			if (fieldOf(t, f.label)) refuse(`${where} › ${name}`, `has two fields named ${f.label}`);
			if (t.fields.some((x) => x.id === f.id))
				refuse(`${where} › ${name}`, `has two fields of one id: ${f.id}`);
			t.fields.push(f);
		}
		things.push(t);
		for (const inner of list(o.holds, `${where} holds`)) read(inner, `${where} › ${name}`, t.id);
		return t.id;
	};
	const rootId = read(top.room, 'the room');
	for (const t of things) t.fields = t.fields.map((f: Field) => refer(f, ids));
	try {
		validate(asDoc(things));
	} catch (e) {
		if (e instanceof ImportError) refuse('it holds', e.message);
		throw e;
	}
	const tree = new Tree(rootId, things);
	for (const t of things)
		if (t.parent && tree.get(t.parent).kind === 'scene' && !off.has(t))
			tree.move(t, tree.get(t.parent), t.x === undefined ? undefined : { x: t.x, y: t.y! });
	tree.settle();
	return { tree, dice };
}
