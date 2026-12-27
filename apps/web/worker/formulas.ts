// What a room's formulas come to, and who may know what of them. An answer is worked out from
// the table as it stands and never stored.
import {
	condition,
	isErr,
	recast,
	show,
	work,
	type Code,
	type Err,
	type InRow,
	type Mention,
	type Sheet,
	type Val
} from 'engine/formula';
import { across } from 'engine/board';
import { tagsIn, type Column, type Field as EngineField, type Row } from 'engine/doc';
import { fieldOf, valueOf, type Field, type Fixed } from './fields';
import { givenOf, SQUARE, type Given } from './given';
import { picked } from './kinds/tree';
import { asCharacter, signed } from './sheet';
import type { Table } from './table';
import { GM, spanOf, type Thing, type Viewer } from './tree';
import { phrases } from './say';

/** Formulas that read one another, one after the next: past this they would overflow the room. */
const DEEPEST = 250;

/** By code alone, since a closer reason could name what its reader may not see. */
export const WHY: Record<Code, string> = phrases({
	'#DIV/0!': 'It divides by zero.',
	'#N/A': 'It found nothing that fits, or asks for the square of something that is on no map.',
	'#NAME?': 'It uses a name that nothing here has.',
	'#NULL!': 'It reads nothing.',
	'#NUM!': 'Its number is too big, or it takes too many steps.',
	'#REF!': "It reads something that isn't there, or that it may not read.",
	'#VALUE!': 'It got the wrong kind of thing, such as a word where it needs a number.',
	'#CYCLE!': 'It reads itself, so it never ends.',
	'#ERROR!': "It can't be read as a formula."
});

const hides = (f: Field, column: string) => f.columns?.some((c) => c.id === column && c.showIf);

const NOBODY: Viewer = { id: '', gm: false };
const NOWHERE = { x: 0, y: 0, w: 0, h: 0 };
/** Whether that id is a name every thing has, and not a field of its own. */
const isGiven = (s: Sheet, id: string): id is Given =>
	!!(s.fields.find((f) => f.id === id) as { given?: true } | undefined)?.given;
/** What stands in a formula for something its reader may not know of. */
export const HIDDEN = '#REF!';

/** Everything the formulas of one state of a table come to, the same for whoever looks. */
export class Answers {
	private readonly known = new Map<string, Val>();
	private readonly sheets = new Map<string, Sheet>();
	private readonly unseen = new Map<string, string[]>();
	private readonly looking = new Map<string, Viewer[]>();
	private deep = 0;

	/** With `asked`, only what is asked for is worked out, as between two lines of a rule. */
	constructor(
		private readonly table: Table,
		asked = false
	) {
		if (asked) return;
		// In the tree's order, or a ring of formulas would show by who looks at it first.
		for (const t of table.tree.all())
			for (const f of t.fields) {
				if (f.formula) this.of(t, f);
				if (f.showIf) this.on(t, f);
				if (f.kind === 'table')
					for (const c of f.columns ?? [])
						for (const r of valueOf(f) as Fixed<Row>[]) {
							this.onCell(t, f, c, r);
							this.cell(t, f, c, r);
						}
			}
	}

	/** What a field's formula gives. A choice's gives its list. */
	of(t: Thing, f: Field): Val {
		if (!f.formula || (f.kind !== 'formula' && f.kind !== 'choice')) return null;
		return this.once(`${t.id}!${f.id}`, () => {
			const v = work(this.sheet(t, f.formula!), signed(f.formula!).text);
			// As in Excel, a formula that reads a blank shows 0.
			return f.kind === 'formula' ? (v ?? 0) : v;
		});
	}

	/** Whether its condition holds. */
	on(t: Thing, f: Field): boolean | Err {
		if (!f.showIf) return true;
		return this.once(`${t.id}!${f.id}?`, () =>
			condition(this.sheet(t, f.showIf!), { showIf: signed(f.showIf!).text })
		) as boolean | Err;
	}

	/**
	 * Whether this person is sent the field. One whose condition is broken is kept back, so
	 * that removing what it reads doesn't give a secret away.
	 */
	shows(v: Viewer, t: Thing, f: Field): boolean {
		const { tree } = this.table;
		return tree.opens(v, t) && (tree.edits(v, t) || this.on(t, f) === true);
	}

	/** What a formula column gives in one row. */
	cell(t: Thing, f: Field, c: Fixed<Column>, r: Fixed<Row>): Val {
		if (c.kind !== 'formula' || !c.formula) return null;
		return this.once(`${t.id}!${f.id}!${c.id}!${r.id}`, () => {
			const { table } = this.row(t, f, r);
			return (
				work(this.sheet(t, c.formula!), signed(c.formula!).text, { table, row: r as Row }) ?? 0
			);
		});
	}

	/** Whether a column's condition holds in one row. */
	onCell(t: Thing, f: Field, c: Fixed<Column>, r: Fixed<Row>): boolean | Err {
		if (!c.showIf) return true;
		return this.once(`${t.id}!${f.id}!${c.id}!${r.id}?`, () =>
			condition(this.sheet(t, c.showIf!), { showIf: signed(c.showIf!).text }, this.row(t, f, r))
		) as boolean | Err;
	}

	/** Whether this person is sent the cell, of a table they are sent. */
	showsCell(v: Viewer, t: Thing, f: Field, c: Fixed<Column>, r: Fixed<Row>): boolean {
		return this.table.tree.edits(v, t) || this.onCell(t, f, c, r) === true;
	}

	/**
	 * What part of a rule says, and the thing as it reads it: by its writer's rights, as a formula.
	 * `presser` set it off.
	 */
	part(t: Thing, stored: string, presser: Viewer): { text: string; sheet: Sheet } {
		return { text: signed(stored).text, sheet: this.sheet(t, stored, presser) };
	}

	/** Whether what is stored on a thing may know its square, as to move it. */
	knowsSquare(t: Thing, stored: string): boolean {
		const { tree } = this.table;
		return !!tree.square(t) && this.allows(t, [signed(stored).by], (v) => tree.onMap(v, t));
	}

	/** How many squares across it stands: its Size, also one worked out. */
	span(t: Thing): number {
		const f = fieldOf(t, 'Size');
		const v = f?.kind === 'formula' && this.of(t, f);
		return typeof v === 'number' ? across(v) : spanOf(t);
	}

	/** Whether what these people wrote on a thing may be let know something that `may` tells of. */
	allows(t: Thing, by: (string | undefined)[], may: (v: Viewer) => boolean): boolean {
		return by.every((who) => this.readers(t, who).every(may));
	}

	/** The table that a stored source names, while whoever set it may read it. */
	source(t: Thing, stored: string): [Thing, Field] | undefined {
		const { by, text } = signed(stored);
		const [id, field = ''] = text.split('!');
		if (!this.reach(this.readers(t, by), t, id, field)) return undefined;
		const from = this.table.tree.get(id);
		const f = from.fields.find((x) => x.id === field)!;
		return f.kind === 'table' ? [from, f] : undefined;
	}

	/** What a choice offers, a text split at its commas. */
	options(t: Thing, f: Field): string[] {
		const v = this.of(t, f);
		const items = (Array.isArray(v) ? v : [v]).filter((x) => x !== null && !isErr(x));
		return [...new Set(items.flatMap((x) => (typeof x === 'string' ? tagsIn(x) : [show(x)])))];
	}

	/** A formula as this person may read it: what they may not know in it reads #REF!. */
	text(v: Viewer, t: Thing, stored: string): string {
		const { by, text } = signed(stored);
		if (v.gm) return text;
		return recast(text, (m) => (this.tells(v, t, by === v.id, m) ? undefined : HIDDEN));
	}

	/** Whether this person may read all that a rule on a thing names there and elsewhere. */
	knows(v: Viewer, t: Thing, stored: string): boolean {
		if (v.gm) return true;
		const { by, text } = signed(stored);
		let all = true;
		recast(text, (m) => {
			all &&= this.tells(v, t, by === v.id, m) && (m.k !== 'ref' || this.shown(v, t, m.id));
			return undefined;
		});
		return all;
	}

	/** Whether they are shown what a rule names by its id alone: a field here, or its row's cell. */
	private shown(v: Viewer, t: Thing, id: string): boolean {
		// Off a map and on one they can't see must be alike to them.
		if (Object.hasOwn(SQUARE, id)) return this.table.tree.onMap(v, t);
		if (id.includes('!') || this.table.tree.edits(v, t)) return true;
		const f = t.fields.find((x) => x.id === id);
		return f ? this.shows(v, t, f) : !t.fields.some((x) => hides(x, id));
	}

	/** Whether this person may read that field of another thing, as named on `t`. */
	reads(v: Viewer, t: Thing, id: string, field: string): boolean {
		return !!this.reach([v], t, id, field);
	}

	private tells(v: Viewer, t: Thing, own: boolean, m: Mention): boolean {
		if (m.k === 'ref') {
			const [id, field] = m.id.split('!');
			return field === undefined || this.reads(v, t, id, field);
		}
		if (own) return true;
		if (m.k === 'name' && m.of !== undefined) return false;
		const words = (m.k === 'str' ? m.v : m.s).toLowerCase();
		return !this.hiddenFrom(v).some((name) => words.includes(name));
	}

	private hiddenFrom(v: Viewer): string[] {
		const { tree } = this.table;
		let names = this.unseen.get(v.id);
		if (!names) {
			const hidden = tree.all().filter((t) => !tree.sees(v, t));
			this.unseen.set(v.id, (names = hidden.map((t) => t.name.toLowerCase())));
		}
		return names;
	}

	private once(key: string, find: () => Val): Val {
		if (this.known.has(key)) return this.known.get(key)!;
		if (this.deep >= DEEPEST) return { err: '#NUM!' };
		// Whoever reads it before it is found has come round in a circle.
		this.known.set(key, { err: '#CYCLE!' });
		this.deep++;
		let v: Val;
		try {
			v = find();
		} catch (e) {
			// One formula can be deep enough by itself to run out of stack.
			if (!(e instanceof RangeError)) throw e;
			v = { err: '#NUM!' };
		}
		this.deep--;
		this.known.set(key, v);
		return v;
	}

	/** The thing as this formula on it, or this part of a rule that `presser` set off, reads it. */
	private sheet(t: Thing, stored: string, presser?: Viewer): Sheet {
		const base = this.base(t);
		const who = this.readers(t, signed(stored).by);
		// What the GM's own makes of a mark or a place may show to all who see this thing. It names
		// neither, so the GM would not know that it tells them of one they don't know.
		const near = who.length ? who : this.lookers(t);
		const know = presser && !presser.gm ? [...near, presser] : near;
		return {
			...base,
			other: (id, field) => this.reach(who, t, id, field, know),
			answer: (id) =>
				isGiven(base, id) ? this.given(t, id, who, know) : this.answer(t, id, t, who)
		};
	}

	/** The players who see that a thing is there, so also when a rule moves it. */
	lookers(t: Thing): Viewer[] {
		let all = this.looking.get(t.id);
		if (!all) {
			const { about, tree } = this.table;
			const players = about.people.map((p) => this.table.viewer(p.id));
			this.looking.set(t.id, (all = players.filter((v) => !v.gm && tree.sees(v, t))));
		}
		return all;
	}

	/** What is asked of a thing that has no field for it, `who` reading its square, `know` the rest. */
	private given(t: Thing, id: Given, who: Viewer[], know: Viewer[]): Val {
		const { tree } = this.table;
		if (id === '_across' || id === '_down') {
			const at = who.every((v) => tree.onMap(v, t)) ? tree.square(t) : undefined;
			return at ? at[SQUARE[id]] + 1 : { err: '#N/A' };
		}
		if (id === '_place') return tree.group(...know)?.name ?? null;
		const marks = tree.marks((x) => know.every((v) => tree.onMap(v, x)));
		if (id === '_mark') return marks.get(t.id)?.name ?? null;
		return !!t.parent && marks.get(t.parent)?.id === t.id;
	}

	/**
	 * What a formula on the thing `on` reads of a formula field, or of a tree: the picked row's
	 * name, by the same rights as the tree's table. The GM's own names the tree alone, so the GM
	 * would not know that it tells players who see `on` of a hidden table.
	 */
	private answer(t: Thing, id: string, on: Thing, who: Viewer[]): Val {
		const f = t.fields.find((x) => x.id === id)!;
		if (f.kind !== 'tree') return this.of(t, f);
		const own = signed(f.from ?? '').text.startsWith(`${on.id}!`);
		const name = picked(this, t, f, who.length ? (own ? [] : who) : this.lookers(on));
		return name === undefined ? { err: HIDDEN } : name || null;
	}

	private base(t: Thing): Sheet {
		let sheet = this.sheets.get(t.id);
		if (!sheet) {
			const who = this.readers(t);
			const as = asCharacter(t);
			const given = givenOf(t, true).map((g) => ({ ...g, tab: '', box: NOWHERE }) as EngineField);
			const asked = (f: EngineField) => ({ ...f, kind: 'formula' as const });
			sheet = {
				...as,
				// Read by its answer, whatever a rule may do with it; so is a tree, whose rows are another's.
				fields: [...as.fields.map((f) => (f.kind === 'map' ? asked(f) : f)), ...given.map(asked)],
				other: (id, field) => this.reach(who, t, id, field),
				answer: (id) => this.answer(t, id, t, who),
				cell: this.cells(t, [])
			};
			this.sheets.set(t.id, sheet);
		}
		return sheet;
	}

	/**
	 * The people who must all be allowed to read what a formula reads: none for the GM's own.
	 * Else its thing's owner, and whoever wrote it: a player could hand someone a thing that
	 * reads out what only its new owner may see.
	 */
	private readers(t: Thing, by?: string): Viewer[] {
		if (by === GM) return [];
		const owner = this.table.tree.ownerOf(t);
		const who = [owner, by].filter((p) => p !== undefined && p !== GM);
		const all = who.map((p) => this.table.viewer(p!));
		return owner && all.length ? all : [NOBODY, ...all];
	}

	private row(t: Thing, f: Field, row: Fixed<Row>): InRow {
		return { table: this.base(t).fields.find((x) => x.id === f.id)!, row: row as Row };
	}

	/** How a formula reads a thing's cells, when all of these people must be shown them. */
	private cells(t: Thing, who: Viewer[]): Sheet['cell'] {
		return (table, { id, kind, showIf }, r) => {
			if (kind !== 'formula' && !showIf) return undefined;
			const f = t.fields.find((x) => x.id === table)!;
			const c = f.columns!.find((x) => x.id === id)!;
			if (!who.every((v) => this.showsCell(v, t, f, c, r))) return { err: HIDDEN };
			return kind === 'formula' && c.formula ? this.cell(t, f, c, r) : undefined;
		};
	}

	/** The other thing's sheet, if all of them may read that field of it now. */
	private reach(
		who: Viewer[],
		from: Thing,
		id: string,
		field: string,
		know = who
	): Sheet | undefined {
		const { tree } = this.table;
		const t = tree.find(id);
		const f = t?.fields.find((x) => x.id === field);
		if (t && !f && givenOf(t, false).some((g) => g.id === field)) {
			// A thing's square is on the map for whoever sees it there, open or not.
			const may = (v: Viewer) => (field === '_mark' ? tree.opens(v, t) : tree.sees(v, t));
			if (id !== from.id && !who.every(may)) return undefined;
			return { ...this.base(t), answer: (g) => this.given(t, g as Given, who, know) };
		}
		if (!t || !f) return undefined;
		// Its own thing is always open to it, as to whoever put it there.
		const answer = (g: string) => this.answer(t, g, from, who);
		if (id === from.id) return { ...this.base(t), answer };
		if (!who.every((v) => this.shows(v, t, f))) return undefined;
		return { ...this.base(t), answer, cell: this.cells(t, who) };
	}
}

/**
 * Who may know of a field, as `shows` says, asked once for many. Without one, who may look
 * inside the thing.
 */
export function shownTo(table: Table, t: Thing, f?: Field): (v: Viewer) => boolean {
	if (!f?.showIf) return (v) => table.tree.opens(v, t);
	const { answers } = table;
	return (v) => answers.shows(v, t, f);
}
