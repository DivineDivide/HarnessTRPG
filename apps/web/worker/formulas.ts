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
import { tagsIn, type Column, type Row } from 'engine/doc';
import { valueOf, type Field, type Fixed } from './fields';
import { asCharacter, signed } from './sheet';
import type { Table } from './table';
import { GM, type Thing, type Viewer } from './tree';

/** Formulas that read one another, one after the next: past this they would overflow the room. */
const DEEPEST = 250;

/** By code alone, since a closer reason could name what its reader may not see. */
export const WHY: Record<Code, string> = {
	'#DIV/0!': 'It divides by zero.',
	'#N/A': 'It found nothing that fits.',
	'#NAME?': 'It uses a name that nothing here has.',
	'#NULL!': 'It reads nothing.',
	'#NUM!': 'Its number is too big, or it takes too many steps.',
	'#REF!': "It reads something that isn't there, or that it may not read.",
	'#VALUE!': 'It got the wrong kind of thing, such as a word where it needs a number.',
	'#CYCLE!': 'It reads itself, so it never ends.',
	'#ERROR!': "It can't be read as a formula."
};

const hides = (f: Field, column: string) => f.columns?.some((c) => c.id === column && c.showIf);

const NOBODY: Viewer = { id: '', gm: false };
/** What stands in a formula for something its reader may not know of. */
export const HIDDEN = '#REF!';

/** Everything the formulas of one state of a table come to, the same for whoever looks. */
export class Answers {
	private readonly known = new Map<string, Val>();
	private readonly sheets = new Map<string, Sheet>();
	private readonly unseen = new Map<string, string[]>();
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

	/** What part of a rule says, and the thing as it reads it: by its writer's rights, as a formula. */
	part(t: Thing, stored: string): { text: string; sheet: Sheet } {
		return { text: signed(stored).text, sheet: this.sheet(t, stored) };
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

	/** The thing as this formula on it reads it. */
	private sheet(t: Thing, stored: string): Sheet {
		const who = this.readers(t, signed(stored).by);
		return { ...this.base(t), other: (id, field) => this.reach(who, t, id, field) };
	}

	private base(t: Thing): Sheet {
		let sheet = this.sheets.get(t.id);
		if (!sheet) {
			const who = this.readers(t);
			sheet = {
				...asCharacter(t),
				other: (id, field) => this.reach(who, t, id, field),
				answer: (id) =>
					this.of(
						t,
						t.fields.find((f) => f.id === id)!
					),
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
	private reach(who: Viewer[], from: Thing, id: string, field: string): Sheet | undefined {
		const t = this.table.tree.find(id);
		const f = t?.fields.find((x) => x.id === field);
		if (!t || !f) return undefined;
		// Its own thing is always open to it, as to whoever put it there.
		if (id === from.id) return this.base(t);
		if (!who.every((v) => this.shows(v, t, f))) return undefined;
		return { ...this.base(t), cell: this.cells(t, who) };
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
