// Rules as a room plays them. The engine runs a press or a turn over all the room's things, and
// asks here what each rule may read and hear, by who wrote it. What came of it is then told to
// each person by what they may know: a rule on a hidden thing leaves no trace with the others.
import type { Character, Row, When } from 'engine/doc';
import { tally } from 'engine/dice';
import { parseLine, rolls, same } from 'engine/formula';
import {
	fire,
	heard,
	holdsNow,
	newsText,
	type Act,
	type Asks,
	type Heard,
	type Listener,
	type News as Change,
	type Ran
} from 'engine/rules';
import type { Op } from 'engine/sync';
import { came, facesOf, type Drawn } from './drawn';
import { labelOf, type Field, type Fixed } from './fields';
import { Answers, HIDDEN, WHY } from './formulas';
import { isEvent } from './given';
import { blankCells, MOST_ROWS } from './kinds/table';
import { tableOf, type TableAt } from './kinds/tree';
import { LIMITS } from './limits';
import type { Line } from './protocol';
import { caughtUp, columnsOf, follows, rowsOf, sourceFor, sourcesOf } from './rows';
import { link, say, type Said, type Words } from './say';
import { asPlay, clockId, engineOp, onTree, signed } from './sheet';
import type { Table } from './table';
import { called } from './topics/tables';
import { GM, newId, type Step, type Thing, type Viewer } from './tree';

type Rule = Listener['rule'];

/** Who may know of what a rule on `t` hears. Nobody does when it isn't there. */
export function hearable(table: Table, t: Thing, when: Fixed<When>): (v: Viewer) => boolean {
	const { tree } = table;
	const id = 'press' in when ? when.press : when.tick;
	const [on, field] = id.includes('!') ? id.split('!') : [t.id, id];
	const from = tree.find(on);
	const nobody = () => false;
	if (!from) return nobody;
	if ('press' in when && !field) return from.kind === 'move' ? (v) => tree.sees(v, from) : nobody;
	if ('press' in when && isEvent(field))
		return from.kind === 'scene' ? (v) => tree.opens(v, from) : nobody;
	const f = from.fields.find((x) =>
		'press' in when
			? (x.kind === 'tree' && x.id === field) ||
				(x.kind === 'table' && columnsOf(x).some((c) => c.id === field && c.kind === 'button'))
			: x.kind === 'clock' && x.id === field
	);
	if (!f) return nobody;
	if (f.kind === 'tree') {
		// That another row was picked is news of its table too.
		const { answers } = table;
		const at = tableOf(answers, from, f, []);
		if (!at) return nobody;
		const both: TableAt[] = [[from, f], at];
		return (v) => both.every(([x, y]) => x.id === t.id || answers.shows(v, x, y));
	}
	// Its own thing is always open to a rule, as it is to a formula.
	if (from.id === t.id) return () => true;
	return 'press' in when ? (v) => tree.edits(v, from) : (v) => table.answers.shows(v, from, f);
}

type May = (v: Viewer) => boolean;

/** Who may know what was marked, or that the group came, where not all who know of the scene do. */
export interface News {
	/** Those by whose rights a rule stands. */
	may: May;
	/**
	 * Those who see what a GM's rule stands on. It names the scene alone, so the GM would not
	 * know that it tells them of something hidden.
	 */
	near: May;
}

/** Whether all who wrote a rule, and its thing's owner, may know of what sets it off. */
export function hears(table: Table, t: Thing, rule: Fixed<Rule>, news?: News): boolean {
	if (!rule.then.some(Boolean)) return false;
	const by = [rule.if, ...rule.then].flatMap((part) => (part ? [signed(part).by] : []));
	const may = hearable(table, t, rule.when);
	const { answers } = table;
	if (!answers.allows(t, by, (v) => may(v) && (!news || news.may(v)))) return false;
	return !news || !by.includes(GM) || answers.lookers(t).every(news.near);
}

const parts = (r: Rule) => [r.if ?? '', ...r.then];

/** Whether this person may know that a rule stands here: they are shown what it stands on. */
function knownTo(answers: Answers, v: Viewer, t: Thing, l: Omit<Listener, 'rule'>): boolean {
	const f = t.fields.find((x) => x.id === l.field.id)!;
	if (!answers.shows(v, t, f)) return false;
	if (!l.column || !l.row) return true;
	return answers.showsCell(v, t, f, l.column, l.row.row);
}

const readsBy =
	(table: Table, v: Viewer, answers: () => Answers) => (c: Character, stored: string) =>
		answers().part(table.tree.get(c.id), stored, v);
const hearsBy = (table: Table, news?: News) => (c: Character, rule: Rule) =>
	hears(table, table.tree.get(c.id), rule, news);

/** Why a thing can't hold what its rules made of it. */
function overfull(t: Thing): Said | undefined {
	if (t.fields.some((f) => f.kind === 'table' && rowsOf(f).length > MOST_ROWS))
		return say('a table holds at most {n} rows', { n: MOST_ROWS });
	const bytes = new TextEncoder().encode(JSON.stringify(t)).byteLength;
	return bytes > LIMITS.row ? say('there is no room for more') : undefined;
}

/** What a press or a turn did, and what each person is told of it. */
export interface Played {
	/** Something in it failed that its presser knows of, so nothing was changed. */
	failed: boolean;
	/** Whether a rule ran that this person knows of. */
	ran(r: Viewer): boolean;
	/** Whether it changed anything that this person is shown. */
	changed(r: Viewer): boolean;
	/** The changes on each thing, with their dice, or why a rule failed; none for no news. */
	rows(r: Viewer): Words[];
	/** The same in one. */
	line(r: Viewer): Words | undefined;
	/**
	 * Its dice, for whoever may read all of what rolled them, with what came of them: the
	 * `result` when there is one, or else the one text they were written into, or their total.
	 */
	drawn(r: Viewer, result?: string): Drawn | undefined;
}

/** Several words told one after another. */
export const joined = (all: Words[], by: ' · ' | ', ' = ' · '): Words =>
	all.reduce((a, b) => {
		if (typeof a === 'string' && typeof b === 'string') return a + by + b;
		return by === ', ' ? say('{a}, {b}', { a, b }) : say('{a} · {b}', { a, b });
	});

/** What someone did, then what its rules did: a roll for those who may know of its dice. */
export function outcome(
	did: Played | undefined,
	r: Viewer,
	title: Words | undefined
): Words | Line | undefined {
	const line = did?.line(r);
	const text = title && line ? joined([title, line]) : (title ?? line);
	const drawn = text && did?.drawn(r);
	return drawn
		? { text, kind: 'dice', roll: { ...(title && { title: [title] }), ...drawn } }
		: text;
}

/** Runs a press, a turn, or one back, of which `past` is what the turn did. */
export function play(
	table: Table,
	v: Viewer,
	act: Act,
	{ past, about }: { past?: Step; about?: News } = {}
): Played {
	const { tree, answers: was } = table;
	const things = new Map(tree.all().map((t) => [t.id, t]));
	const doc = asPlay(tree);
	if (past && 'back' in act) {
		const { clock, at: to } = act.back;
		const own = (ops: Op[]) => ops.flatMap((op) => engineOp(op, tree) ?? []);
		const ops = own(caughtUp(table, tree.lift(past.done), past.done));
		doc.log = [{ id: '', at: 0, text: '', tick: { clock, to, ops, undo: own(past.undo) } }];
	}
	// Between two lines the room has changed, so what they read is worked out anew.
	let live: Answers | null = was;
	const now = () => (live ??= new Answers(table, true));
	const known = new Map<Listener, boolean>();
	const may = new Map<Rule, boolean>();
	const asks: Asks = {
		read: readsBy(table, v, now),
		// Asked while nothing has changed yet, and kept.
		hears(c, rule) {
			if (!may.has(rule)) may.set(rule, hearsBy(table, about)(c, rule));
			return may.get(rule)!;
		},
		known(c, l) {
			if (!known.has(l)) known.set(l, knownTo(was, v, things.get(c.id)!, l));
			return known.get(l)!;
		},
		source(c, f) {
			const t = tree.get(c.id);
			const { from } = t.fields.find((x) => x.id === f.id)!;
			return from ? sourceFor(now(), t, from) : undefined;
		},
		held(c, { table: { id }, row }, col) {
			const t = tree.get(c.id);
			const f = t.fields.find((x) => x.id === id)!;
			const r = rowsOf(f).find((x) => x.id === row.id);
			const src = r?.link && sourcesOf(now(), t)(r);
			const its = columnsOf(f).find((x) => x.id === col.id);
			return src && its && follows(src, its) ? say('follows the row it was taken from') : undefined;
		},
		stays(c, f, stored) {
			const t = tree.get(c.id);
			return !t.fields.some((x) => x.id === f.id) && !now().knowsSquare(t, stored);
		},
		row(c, f) {
			const own = tree.get(c.id).fields.find((x) => x.id === f.id)!;
			return { id: newId(), cells: blankCells(columnsOf(own), rowsOf(own)) };
		},
		full: (c) => overfull(tree.get(c.id)),
		wrote(op) {
			live = null;
			const stands = onTree(tree, op);
			const [, id, , field] = op.p;
			if (stands !== undefined)
				doc.characters.find((c) => c.id === id)!.values[field as string] = stands;
		}
	};
	const { news = [], ran = [], failed = false } = fire(doc, act, table.roller, 0, asks);
	// A turn is told as it was played, and taken back it is told in the same order.
	const at = (n: Change) => things.get(n.on)!.fields.findIndex((f) => f.id === n.field.id);
	if (past) news.sort((a, b) => at(a) - at(b));
	return tell(table, was, things, news, ran, failed);
}

function tell(
	table: Table,
	was: Answers,
	before: ReadonlyMap<string, Thing>,
	news: Change[],
	ran: Ran[],
	failed: boolean
): Played {
	const now = news.length ? table.answers : was;
	const names = (r: Viewer, x: Omit<Listener, 'rule'>): boolean =>
		knownTo(was, r, before.get((x as Ran | Change).on)!, x);
	const told = (r: Viewer, n: Change): boolean => {
		const t = before.get(n.on)!;
		const f = t.fields.find((x) => x.id === n.field.id);
		if (!f) return table.tree.onMap(r, t);
		const cell = (a: Answers) => !n.column || a.showsCell(r, t, f, n.column, n.row!);
		return [was, now].every((a) => a.shows(r, t, f) && cell(a));
	};
	const row = (r: Viewer, on: string, field: { id: string }, x: Row, a: Answers): Words => {
		const t = table.tree.get(on);
		return called({ answers: a, t, f: t.fields.find((y) => y.id === field.id)!, r: x }, r);
	};
	const change = (r: Viewer, given: Change): Words => {
		const n = { ...given, field: { ...given.field, label: labelOf(given.field) } };
		if (!n.row) {
			const [was, now, ...more] = n.what.split(' → ');
			// A text may hold an arrow of its own.
			if (now === undefined || more.length) return newsText(n);
			return say('{field} {was} → {now}', { field: n.field.label, was, now });
		}
		const name = row(r, n.on, n.field, n.row, n.what === '-' ? was : now);
		if (typeof name === 'string') return newsText(n, name);
		const at = { field: n.field.label, row: name, what: n.what };
		return n.column
			? say('{field} {row}: {column} {what}', { ...at, column: n.column.name })
			: say('{field} {what} {row}', at);
	};
	const why = (r: Viewer, { on, field, column, row: at, rule, failed: f }: Ran): Words => {
		const t = before.get(on)!;
		const open = parts(rule).every((part) => was.knows(r, t, part));
		// What a closer reason names is for whoever may read all of the rule.
		const reason = f!.code
			? say(WHY[f!.code])
			: open
				? say('{why}.', { why: f!.why })
				: say("It can't be done.");
		const where = column
			? joined([labelOf(field), row(r, on, field, at!.row, was), column.name], ', ')
			: labelOf(field);
		return say('the rule on {field} failed. {why}', { field: where, why: reason });
	};
	/** A roll tells of what it was made by, so its dice are for whoever may read all of its rule. */
	const dice = (r: Viewer, x: Ran) =>
		x.rolled.length > 0 &&
		names(r, x) &&
		parts(x.rule).every((part) => was.knows(r, before.get(x.on)!, part));
	/** Of what was taken back, the numbers came to nothing. */
	const rolledFor = (r: Viewer) =>
		ran.filter((x) => dice(r, x) && !ran.some((y) => y.on === x.on && y.failed));
	/** Whether these rules wrote their dice into that text. */
	const holdsDice = (n: Change, by: Ran[]) =>
		n.field.kind === 'text' &&
		by.some(
			(x) =>
				x.on === n.on &&
				x.rule.then.some((stored) => {
					if (!stored.trim()) return false;
					const { target, expr } = parseLine(signed(stored).text);
					const here =
						target.t === 'ref' ? target.id === n.field.id : same(target.s, n.field.label);
					return here && !!expr && rolls(expr);
				})
		);
	const rows = (r: Viewer, but: Change[] = [], tallied = true): Words[] =>
		order.flatMap((id): Words[] => {
			const said = [
				...news
					.filter((n) => n.on === id && !but.includes(n) && told(r, n))
					.map((n) => change(r, n)),
				...ran.filter((x) => x.on === id && x.failed && names(r, x)).map((x) => why(r, x))
			];
			if (!said.length) return [];
			const mine = tallied ? rolledFor(r).filter((x) => x.on === id) : [];
			const thing = link(before.get(id)!);
			const rolls = tally(mine.flatMap((x) => x.rolled));
			const at = { thing, text: joined(said, ', ') };
			return [
				rolls ? say('{thing}: {text} ({rolls})', { ...at, rolls }) : say('{thing}: {text}', at)
			];
		});
	const on = [...new Set([...news.map((n) => n.on), ...ran.map((x) => x.on)])];
	const order = on.sort((a, b) => before.get(a)!.n - before.get(b)!.n);
	return {
		failed,
		ran: (r) => ran.some((x) => x.fired && names(r, x)),
		changed: (r) => news.some((n) => told(r, n)),
		rows: (r) => rows(r),
		line(r) {
			const all = rows(r);
			return all.length ? joined(all) : undefined;
		},
		drawn(r, result) {
			const by = failed ? [] : rolledFor(r);
			const terms = by.flatMap((x) => x.rolled);
			const faces = terms.flatMap((x) => x.faces);
			if (!faces.length) return undefined;
			const into = news.filter((n) => holdsDice(n, by) && told(r, n));
			const [text = ''] = into.map((n) => {
				const f = table.tree.get(n.on).fields.find((x) => x.id === n.field.id)!;
				return String(f.value).trim();
			});
			const one = into.length === 1 && text.length <= MOST_SHOWN && !text.includes('\n');
			// Fate dice are always added up.
			const adds = terms.length === 1 || faces.every(([sides]) => sides === 'F');
			const total = adds ? String(terms.reduce((sum, x) => sum + x.total, 0)) : undefined;
			const did = rows(r, result !== undefined || one ? into : [], false);
			return {
				...facesOf(faces),
				...came(faces, result ?? (one ? text : total)),
				...(did.length && { did })
			};
		}
	};
}

/** Letters of a text that stand beside the dice. */
const MOST_SHOWN = 60;

/** A rule as a button's hint tells it: where it stands, and what it says as far as one may read it. */
export interface Would {
	on: string;
	field: string;
	column?: string;
	if?: string;
	/** Left out where it reads what this person may not: then it is known by what it stands on. */
	then?: string[];
}

/** What a press would do, for whoever may press it. */
export interface Does {
	/** Why nothing would come of it. */
	dead?: Words;
	rules?: Would[];
}

/** What every button of one state of a table would do: asked for by each person's view. */
export class Buttons {
	private doc: ReturnType<typeof asPlay> | null = null;
	/** Everything that some rule hears, so that a button none does costs nothing. */
	private readonly ids = new Set<string>();
	private readonly known = new Map<string, Heard[]>();
	private readonly holds = new Map<string, Map<Listener, ReturnType<typeof holdsNow>>>();
	private readonly asks: Pick<Asks, 'hears'>;

	constructor(private readonly table: Table) {
		for (const t of table.tree.all())
			for (const f of t.fields)
				for (const { when } of [...(f.rules ?? []), ...columnsOf(f).flatMap((c) => c.rules ?? [])])
					if ('press' in when)
						this.ids.add(when.press.includes('!') ? when.press : `${t.id}!${when.press}`);
		this.asks = { hears: hearsBy(table) };
	}

	private heard(t: Thing, button: string, row?: { table: string; row: Fixed<Row> }): Heard[] {
		if (!this.ids.has(`${t.id}!${button}`)) return [];
		const key = `${t.id}!${button}!${row?.row.id ?? ''}`;
		let all = this.known.get(key);
		if (!all) {
			this.doc ??= asPlay(this.table.tree);
			const c = this.doc.characters.find((x) => x.id === t.id)!;
			const at = row && {
				table: c.fields.find((f) => f.id === row.table)!,
				row: row.row as Row
			};
			this.known.set(key, (all = heard(this.doc, c, button, at, this.asks)));
		}
		return all;
	}

	/** What this person may know of a Move's press, or of a button's in one row. */
	does(v: Viewer, t: Thing, dice: boolean, button = '', row?: { table: string; row: Fixed<Row> }) {
		const { tree, answers } = this.table;
		const all = this.heard(t, button, row).flatMap(({ on, rules }) =>
			rules
				.filter((l) => knownTo(answers, v, tree.get(on.id), l))
				.map((l) => ({ l, on, t: tree.get(on.id) }))
		);
		const rules = new Map<Rule, Would>();
		for (const { l, t } of all) if (!rules.has(l.rule)) rules.set(l.rule, this.would(v, t, l));
		const dead = dice ? undefined : this.dead(v, all);
		return {
			...(dead && { dead }),
			...(rules.size && { rules: [...rules.values()] })
		} satisfies Does as Does;
	}

	/** What each button column of this thing's tables does, whatever the row. */
	inRows(v: Viewer, t: Thing): { presses?: Record<string, Would[]> } {
		const presses: Record<string, Would[]> = {};
		for (const f of t.fields)
			for (const { id, kind } of columnsOf(f))
				for (const row of kind === 'button' ? rowsOf(f) : []) {
					const { rules } = this.does(v, t, false, id, { table: f.id, row });
					if (rules) presses[id] = rules;
					if (rules) break;
				}
		return Object.keys(presses).length ? { presses } : {};
	}

	private would(v: Viewer, t: Thing, { rule, field, column }: Listener): Would {
		const { answers, tree } = this.table;
		const at = { on: t.id, field: field.id, ...(column && { column: column.id }) };
		const open = tree.edits(v, t) || parts(rule).every((part) => answers.knows(v, t, part));
		if (!open) return at;
		return {
			...at,
			...(rule.if && { if: answers.text(v, t, rule.if) }),
			then: rule.then.filter(Boolean).map((l) => answers.text(v, t, l))
		};
	}

	/**
	 * Why nothing would come of it, as far as this person may know: a condition that reads what
	 * they may not is one that may hold, or a grey button would tell what it reads.
	 */
	private dead(v: Viewer, all: { l: Listener; on: Character; t: Thing }[]): Words | undefined {
		if (!all.length) return say('It has no dice, and no rule hears it yet.');
		let some = false;
		for (const { l, on, t } of all) {
			if (!this.table.answers.knows(v, t, l.rule.if ?? '')) some = true;
			else {
				const holds = this.holdsFor(v, l, on);
				if (typeof holds === 'object')
					return say('The rule on {field} fails. {why}', {
						field: `${t.name}: ${l.column?.name ?? labelOf(l.field)}`,
						why: say(WHY[holds.code ?? '#ERROR!'])
					});
				some ||= holds;
			}
		}
		return some ? undefined : say("None of its rules' conditions hold now.");
	}

	/** Whether its condition holds when this person presses, worked out once for all where it can be. */
	private holdsFor(v: Viewer, l: Listener, on: Character): ReturnType<typeof holdsNow> {
		const who = BY_PRESSER.test(l.rule.if ?? '') ? v.id : '';
		if (!this.holds.has(who)) this.holds.set(who, new Map());
		const known = this.holds.get(who)!;
		if (!known.has(l))
			known.set(l, holdsNow(l, on, { read: readsBy(this.table, v, () => this.table.answers) }));
		return known.get(l)!;
	}
}

/** A name of a mark or a place, which is read by what its presser knows of them. */
const BY_PRESSER = /mark|place/i;

/** Rules as whoever may change their thing is sent them. */
export function rulesView(table: Table, v: Viewer, t: Thing, rules: Field['rules']) {
	return rules?.map((r) => {
		const may = hearable(table, t, r.when);
		const id = 'press' in r.when ? r.when.press : r.when.tick;
		const known = may(v) ? id : HIDDEN;
		const part = (s: string) => table.answers.text(v, t, s);
		return {
			id: r.id,
			when: 'press' in r.when ? { press: known } : { tick: known },
			...(r.if && { if: part(r.if) }),
			then: r.then.map(part),
			// That its writer may not know of something is told to the GM alone.
			...(v.gm && may(v) && r.then.some(Boolean) && !hears(table, t, r) && { deaf: true as const })
		};
	});
}

/** The clock that a ready-made table counts by: the room's first that this rule's writer sees. */
export function roomClock(table: Table, v: Viewer, t: Thing): string | undefined {
	const { tree } = table;
	const root = tree.get(tree.rootId);
	const by = v.gm ? 'GM' : v.id;
	return root.fields
		.filter((f) => f.kind === 'clock')
		.map((f) => clockId(root, f))
		.find((tick) => table.answers.allows(t, [by], hearable(table, t, { tick })));
}
