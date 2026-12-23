// A system is a saved table: one JSON file of nested things, with no people in it.
import { DICE_RULES, type DiceRules } from './protocol';
import {
	GM,
	KINDS,
	MAX_THINGS,
	newId,
	TableError,
	Tree,
	type Field,
	type Kind,
	type Thing,
	type Who
} from './tree';

export interface SystemThing {
	kind: Kind;
	name: string;
	at?: [number, number];
	/** Kept for the GM: a player may not take it. */
	owner?: typeof GM;
	/** Only the GM sees it is there. */
	seen?: 'gm';
	open?: 'all' | 'owner';
	/** [12, 15] is 12 of 15. */
	fields?: Record<string, string | number | [number, number]>;
	holds?: SystemThing[];
}

export interface SystemFile {
	format: 1;
	dice: DiceRules;
	room: SystemThing;
}

export const LIMITS = { name: 80, key: 40, text: 20_000, fields: 60 } as const;

export function cleanName(name: unknown): string {
	if (typeof name !== 'string' || !name.trim()) throw new TableError('A thing needs a name.');
	return name.trim().slice(0, LIMITS.name);
}

export function cleanKey(key: unknown): string {
	if (typeof key !== 'string' || !key.trim()) throw new TableError('A field needs a name.');
	if (/[{}]/.test(key)) throw new TableError("A field's name can't hold { or }.");
	return key.trim().slice(0, LIMITS.key);
}

export function cleanText(text: unknown): string {
	if (typeof text !== 'string') throw new TableError('That is not text.');
	if (text.length > LIMITS.text)
		throw new TableError(`A text holds at most ${LIMITS.text} letters.`);
	return text;
}

/** Named people stay behind: what only they could see goes back to the GM. */
export function writeSystem(tree: Tree, dice: DiceRules): SystemFile {
	const write = (t: Thing): SystemThing => {
		const holds = tree.children(t.id).map(write);
		return {
			kind: t.kind,
			name: t.name,
			...(t.x !== undefined && t.y !== undefined && { at: [t.x, t.y] }),
			...(t.owner === GM && { owner: GM }),
			...(t.seen && { seen: 'gm' }),
			...(t.open && { open: t.open === 'all' ? 'all' : 'owner' }),
			...(t.fields.length && {
				fields: Object.fromEntries(
					t.fields.map((f) => [f.key, f.max === undefined ? f.value : [Number(f.value), f.max]])
				)
			}),
			...(holds.length && { holds })
		};
	};
	return { format: 1, dice, room: write(tree.get(tree.rootId)) };
}

/** Reads a file that anyone may have written: what doesn't fit is refused with its place. */
export function readSystem(file: unknown): { tree: Tree; dice: DiceRules } {
	const refuse = (where: string, why: string): never => {
		throw new TableError(`This file can't be opened: ${where} ${why}.`);
	};
	const object = (v: unknown, where: string) =>
		v !== null && typeof v === 'object' && !Array.isArray(v)
			? (v as Record<string, unknown>)
			: refuse(where, "isn't a thing");

	const top = object(file, 'the file');
	if (top.format !== 1) refuse('the file', "isn't a HarnessTRPG table");
	const dice = top.dice as DiceRules;
	if (!Object.hasOwn(DICE_RULES, String(dice))) refuse('dice', `names no rules: ${String(dice)}`);

	const things: Thing[] = [];
	const read = (v: unknown, where: string, parent?: string): string => {
		if (things.length >= MAX_THINGS) refuse(where, `is past ${MAX_THINGS} things`);
		const o = object(v, where);
		const kind = o.kind as Kind;
		if (!KINDS.includes(kind) || (kind === 'room') !== !parent)
			refuse(where, `has the wrong kind: ${String(o.kind)}`);
		const t: Thing = { id: newId(), kind, name: cleanName(o.name), parent, fields: [] };
		if (!parent) delete t.parent;
		if (Array.isArray(o.at)) {
			const [x, y] = o.at;
			if (!Number.isInteger(x) || !Number.isInteger(y)) refuse(where, 'has a cell of no numbers');
			Object.assign(t, { x, y });
		}
		if (o.owner === GM) t.owner = GM;
		if (o.seen === 'gm') t.seen = [];
		if (o.open !== undefined) t.open = (o.open === 'all' ? 'all' : []) satisfies Who;
		const fields = Object.entries(
			o.fields === undefined ? {} : object(o.fields, `${where} fields`)
		);
		if (fields.length > LIMITS.fields) refuse(where, `has more than ${LIMITS.fields} fields`);
		for (const [key, value] of fields) {
			const [n, max] = Array.isArray(value) ? value : [value, 0];
			const ok = typeof n === 'string' ? !Array.isArray(value) : Number.isFinite(n);
			if (!ok || !Number.isFinite(max)) refuse(`${where} ${key}`, "isn't a number or text");
			const field: Field = { key: cleanKey(key), value: typeof n === 'string' ? cleanText(n) : n };
			t.fields.push(Array.isArray(value) ? { ...field, max } : field);
		}
		things.push(t);
		if (o.holds !== undefined && !Array.isArray(o.holds)) refuse(`${where} holds`, "isn't a list");
		for (const inner of (o.holds as unknown[]) ?? []) read(inner, `${where} › ${t.name}`, t.id);
		return t.id;
	};
	const rootId = read(top.room, 'the room');
	// A reader pushes a thing before its insides, so holders come first and order is kept.
	const tree = new Tree(rootId, things);
	for (const t of things)
		if (t.parent && tree.get(t.parent).kind === 'scene')
			tree.move(t, tree.get(t.parent), t.x === undefined ? undefined : { x: t.x, y: t.y! });
	return { tree, dice };
}
