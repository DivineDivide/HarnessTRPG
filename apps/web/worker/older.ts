// The way from the engine's document to a room's file, the other way round from `sheet.ts`.
// Files of the older sheet and Excel cards both come through here. It runs in the page: a room
// only ever receives the file it makes.
import { spotsOf, squareOf, type Token } from 'engine/board';
import {
	cellOf,
	fits,
	uniqueLabel,
	valueOf,
	type Character,
	type Column,
	type Doc,
	type Entry,
	type Field,
	type Row,
	type Rule,
	type Template
} from 'engine/doc';
import { recast, refText } from 'engine/formula';
import { SNAP } from 'engine/layout';
import { mapSource, treeOf, type Spot as MapSpot } from 'engine/map';
import { sourceOf } from 'engine/source';
import { EVENTS, type Given } from './given';
import { KIND_NAME } from './kinds';
import { MOST_COLUMNS, MOST_ROWS } from './kinds/table';
import { LIMITS } from './limits';
import { say, type Words } from './say';
import { KEPT } from './site';
import {
	ID,
	MOST_TABS,
	MOST_TEMPLATES,
	type AnyFile,
	type SystemField,
	type SystemFile,
	type SystemThing
} from './system';
import { GM, newId, type Kind } from './tree';

export interface Older {
	file: SystemFile;
	/** The pictures written into it, by the word that stands in the file for each. */
	pictures: Map<string, string>;
	left: Left[];
}

/** What a file becomes, by the kind of thing; `rest` is what becomes none. */
export type Part = Exclude<Kind, 'room'> | 'table' | 'clock' | 'template' | 'picture' | 'rest';

/** What could not come along, or not as it was, and with which kind of thing it is told. */
export interface Left {
	on: Part;
	says: Words;
}

/** The most squares of a scene's map, each way. */
const MOST_SQUARES = 60;
/** The least height of a note on a sheet, to show its name and a line of it. */
const NOTE = 88;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const short = (s: string) => (s.length > LIMITS.label ? `${s.slice(0, LIMITS.label - 1)}…` : s);
const byGm = (text: string) => `{${GM}}${text}`;

/** A thing's name as a room takes it. */
const called = (name: string, or: string) => name.trim().slice(0, LIMITS.name) || or;

class Moving {
	readonly pictures = new Map<string, string>();
	readonly left: Left[] = [];
	private readonly room = newId();
	private readonly token = `picture-${newId()}`;
	private readonly words = new Map<string, string>();
	private readonly things = new Map<string, string>();
	/** Each Move by the button it was, since characters made from one template share its id. */
	private readonly moves = new Map<string, string>();
	/** By field, the scene that a board or a map of places is. */
	private readonly scenes = new Map<string, { id: string; is: 'board' | 'map' }>();
	/** By field, the square that a number was of a character who stands on a board. */
	private readonly stood = new Map<string, Given>();
	/** By field, what stays behind, to say which formulas miss it. */
	private readonly gone = new Map<string, string>();

	constructor(private readonly doc: Doc) {
		for (const c of doc.characters) this.things.set(c.id, newId());
		const stands = new Set<string>();
		for (const c of doc.characters)
			for (const f of c.fields) {
				if (f.kind !== 'board' && !(f.kind === 'map' && this.ofPlaces(c, f))) continue;
				this.scenes.set(`${c.id}!${f.id}`, { id: newId(), is: f.kind });
				for (const { id, place } of f.kind === 'board' ? spotsOf(doc, f, true).spots : []) {
					if ('field' in place || stands.has(id)) continue;
					stands.add(id);
					this.stood.set(`${id}!${place.across}`, '_across');
					this.stood.set(`${id}!${place.down}`, '_down');
				}
			}
	}

	/**
	 * Whether a map is one of places, whose rows have pictures or whose place a table keeps. Any
	 * other is a tree of rows, such as what a character learns, and stays on its sheet.
	 */
	private ofPlaces(c: Character, f: Field): boolean {
		const { columns = [], rows = [] } = mapSource(this.doc, f) ?? {};
		const looks = columns.filter((x) => x.kind === 'image');
		const kept = ({ follows }: Field) => follows === `${c.id}!${f.id}`;
		return (
			rows.some((r) => looks.some((x) => cellOf(r, x))) ||
			this.doc.characters.some((x) => x.fields.some(kept))
		);
	}

	/** An id as a file may hold one. Most are kept, so that a field still answers to its own. */
	private word(id: string): string {
		if (ID.test(id)) return id;
		if (!this.words.has(id)) this.words.set(id, newId());
		return this.words.get(id)!;
	}

	/** One's own field by its id, one of another's with the owner before it. */
	private ref(on: Layout, id: string, away: boolean): string {
		const [of, own] = id.includes('!') ? id.split('!') : [on.id, id];
		const scene = this.scenes.get(`${of}!${own}`);
		if (scene) return scene.is === 'map' ? '_place' : `${scene.id}!_mark`;
		const square = this.stood.get(`${of}!${own}`);
		if (square) return away || id !== own ? `${this.things.get(of)}!${square}` : square;
		if (on.fields.some((f) => f.id === id))
			return away ? `${on.as}!${this.word(id)}` : this.word(id);
		if (this.doc.clocks.some((k) => k.id === id)) return `${this.room}!${this.word(id)}`;
		const [thing, field] = id.split('!');
		if (field === undefined) return this.word(id);
		return `${this.things.get(thing) ?? this.word(thing)}!${this.word(field)}`;
	}

	/** The same formula or rule, its names as they are here. `away` it stands on another thing. */
	private text(on: Layout, where: string, text: string, away = false): string {
		return recast(text, (m) => {
			if (m.k !== 'ref') return undefined;
			const { id, prop, col } = m as typeof m & { prop?: string; col?: string };
			const lost = this.gone.get(id.includes('!') ? id : `${on.id}!${id}`);
			if (lost) this.missing(on, where, lost);
			const column = col === undefined ? '' : `[${this.word(col)}]`;
			return refText(this.ref(on, id, away)) + (prop ? `.${prop}` : '') + column;
		});
	}

	private leave(on: Part, says: Words) {
		this.left.push({ on, says });
	}

	private missing(on: Layout, where: string, what: string) {
		const line = say('{field} on {thing} names {what}, which stays behind.', {
			field: short(where),
			thing: on.name,
			what
		});
		if (!this.left.some((x) => JSON.stringify(x.says) === JSON.stringify(line)))
			this.leave(on.is, line);
	}

	private rules(on: Layout, where: string, rules: Rule[] | undefined): Rule[] | undefined {
		return rules?.map(({ id, when, then, if: only }) => ({
			id: this.word(id),
			when: this.when(on, when),
			...(only?.trim() && { if: byGm(this.text(on, where, only)) }),
			then: then.filter((l) => l.trim()).map((l) => byGm(this.text(on, where, l)))
		}));
	}

	private when(on: Layout, when: Rule['when']): Rule['when'] {
		if ('tick' in when) {
			const clock = this.doc.clocks.some((k) => k.id === when.tick);
			return clock ? { tick: `${this.room}!${this.word(when.tick)}` } : when;
		}
		const { press } = when;
		const long = press.includes('!') ? press : `${on.id}!${press}`;
		const scene = this.scenes.get(long);
		// A map was moved on anywhere, and each of its places is a scene inside it.
		if (scene) return { press: `${scene.id}!${scene.is === 'map' ? EVENTS.within : EVENTS.mark}` };
		const move = this.moves.get(long);
		// A button in a table's column is pressed there, by its own id.
		return { press: move ? `${move}!` : this.ref(on, press, false) };
	}

	/** A picture written into the file gives its place to a word, until the site keeps it. */
	private picture(on: Layout | null, address: string): string {
		if (!address.startsWith('data:')) {
			if (address && !/^(https:\/\/|\/(?!\/))/.test(address))
				this.leave(
					'picture',
					say(
						'{thing}: a picture’s address starts with neither https:// nor /, so it won’t show.',
						{
							thing: on?.name ?? say('The room')
						}
					)
				);
			return address.slice(0, LIMITS.text);
		}
		for (const [word, data] of this.pictures) if (data === address) return word;
		const word = `${this.token}-${this.pictures.size}`;
		this.pictures.set(word, address);
		return word;
	}

	private cut(on: Layout, where: string, text: string): string {
		if (text.length <= LIMITS.text) return text;
		this.leave(
			on.is,
			say('{field} on {thing}: all past its first {n} letters.', {
				field: short(where),
				thing: on.name,
				n: LIMITS.text
			})
		);
		return text.slice(0, LIMITS.text);
	}

	private column(on: Layout, table: Field, c: Column): Column {
		const where = `${table.label} › ${c.name}`;
		const { id, name, formula, showIf, from, rules, ...rest } = c;
		const away = from && this.source(on, where, from);
		return {
			...rest,
			id: this.word(id),
			name: name.slice(0, LIMITS.name),
			...(formula && { formula: byGm(this.text(on, where, formula)) }),
			...(showIf && { showIf: byGm(this.text(on, where, showIf)) }),
			...(away && { from: byGm(away) }),
			...(rules && { rules: this.rules(on, where, rules) })
		};
	}

	/** Another table that this one draws on, as `thing!field`. */
	private source(on: Layout, where: string, id: string): string {
		const lost = this.gone.get(id);
		if (lost) this.missing(on, where, lost);
		return this.ref(on, id, true);
	}

	private rows(on: Layout, f: Field, rows: Row[], columns: Column[]): Row[] {
		const pictures = new Set(columns.filter((c) => c.kind === 'image').map((c) => c.id));
		const cell = (id: string, v: Row['cells'][string]) => {
			if (typeof v !== 'string') return v;
			return pictures.has(id) ? this.picture(on, v) : this.cut(on, f.label, v);
		};
		const known = ['number', 'resource', 'track', 'tags', 'text'] as const;
		const whole = rows.slice(0, MOST_ROWS).map((r): Row => {
			const cells = Object.entries(r.cells)
				.filter(([, v]) => known.some((k) => fits(k, v)))
				.map(([id, v]) => [this.word(id), cell(id, v)]);
			const { link } = r;
			return {
				id: this.word(r.id),
				cells: Object.fromEntries(cells),
				...(link && {
					link: { table: byGm(this.source(on, f.label, link.table)), row: this.word(link.row) }
				})
			};
		});
		if (rows.length > MOST_ROWS) this.past(on, f.label, say('{n} rows', { n: MOST_ROWS }));
		return whole;
	}

	private past(on: Layout, where: string, most: Words) {
		this.leave(
			'table',
			say('{field} on {thing}: all past the first {most}.', {
				field: short(where),
				thing: on.name,
				most
			})
		);
	}

	/** A field as it is here; `value` is unset on a template. */
	private field(on: Layout, f: Field, label: string, value: unknown): SystemField {
		const { choices, pages, cards, hideLabel, bar, formula, showIf, from, rules } = f;
		const columns = f.columns?.slice(0, MOST_COLUMNS);
		if (f.columns && f.columns.length > MOST_COLUMNS)
			this.past(on, f.label, say('{n} columns', { n: MOST_COLUMNS }));
		if (f.follows)
			this.leave(
				'scene',
				say('{field} on {thing} no longer follows the map: its row stays as it is.', {
					field: short(f.label),
					thing: on.name
				})
			);
		const tree = f.kind === 'map' ? { rows: mapSource(this.doc, f)?.rows ?? [] } : undefined;
		const draws =
			f.kind === 'table' || (['choice', 'map'].includes(f.kind) && !!sourceOf(this.doc, from));
		const drawn = draws && from && this.source(on, f.label, from);
		const held = () => {
			if (f.kind === 'table') return this.rows(on, f, value as Row[], columns ?? []);
			if (f.kind === 'image') return this.picture(on, value as string);
			if (tree) return tree.rows.some((r) => r.id === value) ? this.word(value as string) : '';
			return typeof value === 'string' ? this.cut(on, f.label, value) : value;
		};
		return {
			id: this.word(f.id),
			label,
			kind: tree ? 'tree' : (f.kind as SystemField['kind']),
			...this.place(f),
			...(choices && { choices }),
			...(pages && { pages }),
			...(cards && { cards }),
			// A field with no name is given one, which its sheet goes on not showing.
			...((hideLabel || !f.label.trim()) && { hideLabel: true as const }),
			// Here a bar is what one takes away, and there it was what one added.
			...(f.kind === 'resource' ? { bar: !!bar } : bar && { bar }),
			...(formula && { formula: byGm(this.text(on, f.label, formula)) }),
			...(showIf && { showIf: byGm(this.text(on, f.label, showIf)) }),
			...(drawn && { from: byGm(drawn) }),
			...(tree && { parents: this.parents(f, tree.rows) }),
			...(columns && { columns: columns.map((c) => this.column(on, f, c)) }),
			...(rules && { rules: this.rules(on, f.label, rules) }),
			...(value !== undefined && { value: held() as SystemField['value'] })
		};
	}

	/** What each row of a tree hangs from. A row that is gone is nowhere on it. */
	private parents({ parents = {} }: Field, rows: readonly Row[]): Record<string, string> {
		const there = rows.filter((r) => Object.hasOwn(parents, r.id));
		return Object.fromEntries(
			there.map((r) => [this.word(r.id), parents[r.id] && this.word(parents[r.id])])
		);
	}

	private place(f: Field) {
		return { tab: this.word(f.tab), box: f.box, ...(f.bind && { bind: this.word(f.bind) }) };
	}

	private move(on: Layout, f: Field): SystemThing {
		const { showIf } = f;
		if (showIf)
			this.leave(
				'move',
				say('{field} on {thing}: a Move always shows, so its condition is on its dice.', {
					field: short(f.label),
					thing: on.name
				})
			);
		return {
			id: this.moves.get(`${on.id}!${f.id}`),
			kind: 'move',
			name: called(f.label, 'Move'),
			spot: this.place(f),
			fields: [
				{
					label: 'Dice',
					kind: 'text',
					value: '',
					...(showIf && { showIf: byGm(this.text(on, f.label, showIf, true)) })
				}
			]
		};
	}

	/** A list of entries is a note for each, on the sheet where the list stood if they fit there. */
	private notes(on: Layout, f: Field, entries: Entry[]): SystemThing[] {
		const { box, showIf } = f;
		const high = Math.floor((box.h + SNAP) / entries.length / SNAP) * SNAP;
		this.leave(
			'note',
			entries.length
				? say(
						'{field} on {thing}: each entry is a note now, and the list’s own name stays behind.',
						{
							field: short(f.label),
							thing: on.name
						}
					)
				: say('{field} on {thing}: a list with no entries.', {
						field: short(f.label),
						thing: on.name
					})
		);
		return entries.map(({ name, text }, i) => ({
			kind: 'note',
			name: called(name, called(f.label, 'Note')),
			...(high >= NOTE + SNAP && {
				spot: { ...this.place(f), box: { ...box, y: box.y + i * high, h: high - SNAP } }
			}),
			fields: [
				{
					label: 'Text',
					kind: 'text',
					value: this.cut(on, f.label, text),
					...(showIf && { showIf: byGm(this.text(on, f.label, showIf, true)) })
				}
			]
		}));
	}

	/** What `sheet` holds and shows, for a character or, without values, for a template. */
	private sheet(on: Layout, values?: Character): Pick<SystemThing, 'tabs' | 'fields' | 'holds'> {
		const fields: SystemField[] = [];
		const holds: SystemThing[] = [];
		const labels: { id: string; label: string }[] = [];
		for (const f of on.fields) {
			if (f.kind === 'button') holds.push(this.move(on, f));
			else if (f.kind === 'entries') {
				if (values) holds.push(...this.notes(on, f, valueOf(values, f) as Entry[]));
			} else if (![this.scenes, this.gone].some((x) => x.has(`${on.id}!${f.id}`))) {
				const label = this.label(on, f, labels);
				labels.push({ id: f.id, label });
				const v = values && valueOf(values, f);
				// How many boxes a track has is its shape.
				const none = f.kind === 'track' ? [false, false, false, false] : undefined;
				fields.push(this.field(on, f, label, v ?? none));
			}
		}
		if (on.tabs.length > MOST_TABS)
			this.leave(
				on.is,
				say('{thing}: the tabs past the first {n}. What was on them is under its sheet.', {
					thing: on.name,
					n: MOST_TABS
				})
			);
		const tabs = on.tabs.slice(0, MOST_TABS).map(({ id, name }, i) => ({
			id: this.word(id),
			name: name.trim() || String(i + 1)
		}));
		return { tabs, fields, ...(holds.length && { holds }) };
	}

	/** A name that no other field of the thing has, since fields are found by theirs. */
	private label(on: Layout, f: Field, taken: { id: string; label: string }[]): string {
		const kind = KIND_NAME[f.kind === 'map' ? 'tree' : (f.kind as keyof typeof KIND_NAME)];
		const plain = f.label.replaceAll('{', '(').replaceAll('}', ')').trim();
		const cut = (plain || kind).slice(0, LIMITS.label);
		const label =
			uniqueLabel(cut, taken) === cut ? cut : uniqueLabel(cut.slice(0, LIMITS.label - 4), taken);
		if (plain && label !== f.label.trim())
			this.leave(
				on.is,
				say('{field} on {thing} is called {now} here.', {
					field: short(f.label),
					thing: on.name,
					now: label
				})
			);
		return label;
	}

	/** Notes what of a sheet has no place among a thing's fields, before anything names it. */
	private sort(on: Layout) {
		let n = 0;
		const past: string[] = [];
		for (const f of on.fields) {
			const id = `${on.id}!${f.id}`;
			if (f.kind === 'button') this.moves.set(id, newId());
			else if (this.scenes.has(id)) continue;
			else if (f.kind === 'board' || f.kind === 'entries') this.gone.set(id, short(f.label));
			else if (++n > LIMITS.fields) {
				this.gone.set(id, short(f.label));
				past.push(short(f.label));
			}
		}
		if (past.length)
			this.leave(
				on.is,
				say('{thing} holds at most {n} fields, so not: {fields}.', {
					thing: on.name,
					n: LIMITS.fields,
					fields: past.join(', ')
				})
			);
	}

	/** The tree of a map of places is scenes inside scenes. */
	private map(on: Layout, f: Field, c: Character): SystemThing {
		const src = mapSource(this.doc, f);
		const { spots, unplaced } = src
			? treeOf(src, f.parents)
			: { spots: [], unplaced: [] as { row: Row; name: string }[] };
		const image = src?.columns.find((x) => x.kind === 'image');
		const scene = (name: string, row: Row | undefined, holds: SystemThing[]): SystemThing => ({
			kind: 'scene',
			name: called(name, 'Scene'),
			fields: this.squares(on, 12, 8, String((row && image && cellOf(row, image)) ?? '')),
			...(holds.length && { holds })
		});
		const under = (parent: string | null): SystemThing[] =>
			spots
				.filter((s: MapSpot) => s.parent === parent)
				.map((s) => scene(s.name, s.row, under(s.row.id)));
		const waiting = unplaced.map(({ row, name }) => ({
			...scene(name, row, []),
			off: true as const
		}));
		if (valueOf(c, f))
			this.leave(
				'scene',
				say('{field} on {thing}: where the group stood on it.', {
					field: short(f.label),
					thing: on.name
				})
			);
		return {
			id: this.scenes.get(`${c.id}!${f.id}`)!.id,
			...scene(f.label, undefined, [...under(null), ...waiting]),
			...this.kept(c)
		};
	}

	private squares(on: Layout, columns: number, rows: number, picture: string): SystemField[] {
		return [
			{ label: 'Columns', kind: 'number', value: columns },
			{ label: 'Rows', kind: 'number', value: rows },
			{ label: 'Picture', kind: 'image', value: this.picture(on, picture) }
		];
	}

	private kept = (c: Character): Pick<SystemThing, 'seen' | 'owner'> =>
		c.hidden ? { seen: 'gm', owner: GM } : {};

	/** A board is a scene. A character stands on the first one that shows it. */
	private board(on: Layout, f: Field, c: Character, people: Map<string, SystemThing>): SystemThing {
		const { spots, loose } = spotsOf(this.doc, f, true);
		const side = squareOf(f);
		const most = (along: (s: (typeof spots)[0]) => number, size: number) => {
			const needs = Math.max(...spots.map((s) => Math.round(along(s)) + Math.ceil(s.span) - 1), 1);
			return Math.min(MOST_SQUARES, Math.max(needs, Math.floor(size / side)));
		};
		const [columns, rows] = [most((s) => s.x, f.box.w), most((s) => s.y, f.box.h)];
		const at = (s: (typeof spots)[0]): [number, number] => {
			if (s.x > columns || s.y > rows)
				this.leave(
					'scene',
					say('{thing} stood past the {n} squares that a map has at most.', {
						thing: s.name,
						n: MOST_SQUARES
					})
				);
			return [Math.round(s.x) - 1, Math.round(s.y) - 1];
		};
		const secret = !!this.doc.characters.find((x) => f.from?.startsWith(`${x.id}!`))?.hidden;
		const item = ({ name, icon, span }: Token): SystemThing => ({
			kind: 'item',
			name: called(name, 'Token'),
			fields: [
				...(icon
					? [{ label: 'Picture', kind: 'image' as const, value: this.picture(on, icon) }]
					: []),
				...(span > 1 ? [{ label: 'Size', kind: 'number' as const, value: span }] : [])
			]
		});
		const holds: SystemThing[] = [];
		for (const s of spots) {
			if ('field' in s.place) holds.push({ ...item(s), at: at(s) });
			else if (people.has(s.id)) {
				holds.push({ ...people.get(s.id)!, at: at(s) });
				people.delete(s.id);
			} else
				this.leave(
					'scene',
					say('{thing} stands in one scene only, so not on {field} too.', {
						thing: s.name,
						field: short(f.label)
					})
				);
		}
		for (const s of loose)
			if ('field' in s.place) holds.push({ ...item(s), off: true, ...(secret && { seen: 'gm' }) });
		this.tokens(on, f);
		return {
			id: this.scenes.get(`${c.id}!${f.id}`)!.id,
			kind: 'scene',
			name: called(f.label, 'Board'),
			...this.kept(c),
			fields: this.squares(on, columns, rows, f.picture ?? ''),
			...(holds.length && { holds })
		};
	}

	/** What a board read from fields that a scene doesn't, or not by that name. */
	private tokens(on: Layout, f: Field) {
		const say_ = (p: string, name: string) =>
			this.leave('scene', say(p, { field: short(f.label), thing: on.name, name }));
		const used = (label?: string) =>
			!!label && this.doc.characters.some((c) => c.fields.some((x) => same(x.label, label)));
		if (f.across && f.down)
			say_(
				'{field} on {thing}: the numbers {name} stay as they are, and what read them reads the token’s square.',
				`${f.across}, ${f.down}`
			);
		if (used(f.icon) && !same(f.icon!, 'Picture'))
			say_(
				'{field} on {thing}: a token shows the field Picture here, and not {name}.',
				short(f.icon!)
			);
		if (used(f.span) && !same(f.span!, 'Size'))
			say_(
				'{field} on {thing}: a token is as big as its field Size here, and not {name}.',
				short(f.span!)
			);
	}

	private template(t: Template): SystemThing {
		const on: Layout = {
			...t,
			is: 'template',
			as: newId(),
			name: called(t.name, 'Template')
		};
		this.sort(on);
		for (const f of t.fields)
			if (f.kind === 'entries' || f.kind === 'board')
				this.leave(
					on.is,
					say('{field} on the template {thing}: it has no place on one here.', {
						field: short(f.label),
						thing: on.name
					})
				);
		return { id: on.as, kind: 'character', name: on.name, ...this.sheet(on) };
	}

	all(name: string): SystemFile {
		const { doc } = this;
		const on = (c: Character): Layout => ({
			...c,
			is: 'character',
			as: this.things.get(c.id)!,
			name: called(c.name, 'Character')
		});
		// All of them first, since a formula may name what a later one holds.
		for (const c of doc.characters) this.sort(on(c));
		const people = new Map<string, SystemThing>(
			doc.characters.map((c) => {
				const { as: id, name } = on(c);
				return [c.id, { id, kind: 'character', name, ...this.kept(c), ...this.sheet(on(c), c) }];
			})
		);
		const scenes = doc.characters.flatMap((c) =>
			c.fields.flatMap((f): SystemThing[] => {
				if (!this.scenes.has(`${c.id}!${f.id}`)) return [];
				if (f.showIf)
					this.leave(
						'scene',
						say('{field} on {thing}: the condition by which it showed.', {
							field: short(f.label),
							thing: on(c).name
						})
					);
				return [f.kind === 'map' ? this.map(on(c), f, c) : this.board(on(c), f, c, people)];
			})
		);
		const clocks: SystemField[] = [];
		for (const k of doc.clocks) {
			const label = this.label(
				{ is: 'clock', id: '', as: this.room, name, tabs: [], fields: [] },
				{ ...k, label: k.name || 'Clock', kind: 'clock' } as never,
				clocks as { id: string; label: string }[]
			);
			clocks.push({ id: this.word(k.id), label, kind: 'clock', value: k.now });
		}
		if (doc.templates.length > MOST_TEMPLATES)
			this.leave('template', say('The templates past the first {n}.', { n: MOST_TEMPLATES }));
		const templates = doc.templates.slice(0, MOST_TEMPLATES).map((t) => this.template(t));
		if (doc.log?.length) this.leave('rest', say('The log.'));
		return {
			format: 2,
			dice: 'DiceBot',
			room: {
				id: this.room,
				kind: 'room',
				name: called(name, 'Room'),
				...(clocks.length && { fields: clocks }),
				holds: [...people.values(), ...scenes]
			},
			...(templates.length && { templates })
		};
	}
}

/** Whose fields a formula names by their ids alone, and the id it is known by here. */
interface Layout extends Pick<Character, 'id' | 'name' | 'tabs' | 'fields'> {
	as: string;
	is: Part;
}

export function fromDoc(doc: Doc, name: string): Older {
	const moving = new Moving(doc);
	const file = moving.all(name);
	return { file, pictures: moving.pictures, left: moving.left };
}

/** What version 2 kept that version 3 drops without a word, read from the file as it was. */
export function droppedBy(old: unknown): Left[] {
	const { version, presets, clocks, characters } = old as Record<string, unknown>;
	if (version !== 1 && version !== 2) return [];
	const some = (list: unknown, has: (x: Record<string, unknown>) => unknown) =>
		Array.isArray(list) && list.some((x) => x && has(x));
	const rules = (x: Record<string, unknown>) => Array.isArray(x.rules) && x.rules.length > 0;
	const out: Left[] = [];
	if (Array.isArray(presets) && presets.length)
		out.push({ on: 'rest', says: say('The ready-made statuses.') });
	if (some(clocks, rules)) out.push({ on: 'clock', says: say('The rules on clocks.') });
	if (some(characters, (c) => some(c.statuses, rules)))
		out.push({ on: 'character', says: say('The rules on statuses.') });
	return out;
}

/** The file with its pictures where the site keeps them. One that isn't kept leaves none. */
export function withPictures<F extends AnyFile>(file: F, at: ReadonlyMap<string, string>): F {
	const swap = (_: string, v: unknown) =>
		typeof v === 'string' ? (at.get(v) ?? v.replace(KEPT, (a) => at.get(a) ?? a)) : v;
	return JSON.parse(JSON.stringify(file, swap));
}
