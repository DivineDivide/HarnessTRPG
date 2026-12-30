// A room's table: what each person's message does, what it lets each of them see, and how
// each line of the log reads to them. It needs no Cloudflare, so all of it is tested plainly.
import { apply, diff, revert, type Op } from 'engine/sync';
import { fairDice, type Roller } from './dice';
import type { Field, Fixed } from './fields';
import { Answers } from './formulas';
import { ownWords } from './kinds/formula';
import { tableOf } from './kinds/tree';
import { TableError } from './limits';
import { Buttons } from './play';
import type { ClientMessage, DiceRules, Line, LogEntry, ServerMessage, View } from './protocol';
import { caughtUp, keepUp, typedIn } from './rows';
import { say, type Words } from './say';
import { deep, readSystem, type SystemFile, type Template } from './system';
import { handlers } from './topics';
import { Tree, type Step, type Thing, type Viewer, type Who } from './tree';
import { viewOf } from './view';

export interface Person {
	id: string;
	name: string;
	gm?: true;
}

/** What a room keeps beside its things. */
export interface About {
	/** Whoever made it. */
	owner: string;
	/** Everyone who has joined, in the order they came. */
	people: Person[];
	discord: string;
	dice: DiceRules;
	/** Characters' shapes to start new ones from. */
	templates?: Template[];
	/** The room's own thing. */
	root: string;
}

/** A log line in each reader's own words, so none names a thing its reader may not see. */
export interface NewEntry {
	who: string;
	by?: string;
	/** By person; "*" is anyone else, and an empty text sends that person nothing. */
	text: Record<string, Words | Line>;
	/** Set in lines from before each reader's had its kind. */
	roll?: true;
	/** Given when the room keeps it. */
	id?: string;
}

export interface Result {
	reply?: ServerMessage;
	log?: NewEntry;
	/** An older line that this took back, or did again. */
	struck?: { log: NewEntry; undone: boolean };
	/** A thing to open on the screen of everyone who sees it. */
	show?: string;
	/** `show` is only for those who may look inside. */
	within?: true;
	/** A table to keep as a system. */
	save?: SystemFile;
	/** It was a press, whose rules may change what its sender may not: so may taking it back. */
	pressed?: true;
	/** Nothing its sender is shown changed, so it is no step of theirs: undoing it would tell. */
	unseen?: true;
	/** The clock that moved, and its reading since: Back looks its step up by these. */
	turn?: Turn;
}

export interface Turn {
	clock: string;
	to: number;
}

/** A step as the room keeps it. */
export interface Kept extends Step {
	pressed?: true;
}

export const ANYONE_ELSE = '*';

/** The line this person gets, if any. */
export function lineOf(e: NewEntry, person: string): Line | undefined {
	const own = e.text[Object.hasOwn(e.text, person) ? person : ANYONE_ELSE];
	if (!own) return undefined;
	if (typeof own === 'object' && 'text' in own) return own;
	return { text: own, ...(e.roll && { kind: 'dice' as const }) };
}

/** What it says to this person, if anything. */
export const readEntry = (e: NewEntry, person: string): Words | undefined =>
	lineOf(e, person)?.text;

export class Table {
	/** Fair dice; a test passes the faces it wants. */
	roller: Roller = fairDice;
	/** The last turn that brought a clock to a reading and still stands; the room has its log. */
	turnTo: (turn: Turn) => Step | undefined = () => undefined;
	readonly tree: Tree;
	private wasAbout: Fixed<About> | null = null;
	private aboutCopied = false;
	private worked: Answers | null = null;
	private pressable: Buttons | null = null;
	/** Whether rows have followed amid the changes since the last `settle`. */
	private caught = false;

	constructor(
		private nowAbout: Fixed<About>,
		things: Iterable<Thing>
	) {
		this.tree = new Tree(nowAbout.root, things);
		// Only what the Size asks for is worked out, since this is asked amid a change.
		this.tree.span = (t) => new Answers(this, true).span(t);
	}

	/** A new table set as a system's file says; whoever makes it owns it and is its GM. */
	static create(file: unknown, by: { id: string; name: string }): Table {
		const { tree, dice, templates } = readSystem(file);
		const people: Person[] = [{ id: by.id, name: by.name, gm: true }];
		const about: About = { owner: by.id, people, discord: '', dice, root: tree.rootId };
		if (templates.length) about.templates = templates;
		return new Table(about, tree.all());
	}

	get about(): Fixed<About> {
		return this.nowAbout;
	}

	/** What the room keeps beside its things, to change; as `Tree.edit` is for a thing. */
	editAbout(): About {
		this.wasAbout ??= this.nowAbout;
		if (!this.aboutCopied) this.nowAbout = structuredClone(this.nowAbout) as About;
		this.aboutCopied = true;
		return this.nowAbout as About;
	}

	/** What its formulas come to, worked out once for all who look before the next change. */
	get answers(): Answers {
		if (this.aboutCopied || this.tree.changing) return new Answers(this);
		return (this.worked ??= new Answers(this));
	}

	/** What its Moves and buttons would do, worked out once as `answers` are. */
	get buttons(): Buttons {
		if (this.aboutCopied || this.tree.changing) return new Buttons(this);
		return (this.pressable ??= new Buttons(this));
	}

	/** The same table to try things on: nothing done there is kept, sent or undone here. */
	twin(): Table {
		return new Table(this.nowAbout, this.tree.all());
	}

	/** Between the changes of one step: the next finds the table as it would after each by hand. */
	pause(): void {
		keepUp(this);
		this.caught = true;
		if (!this.aboutCopied && !this.tree.changing) return;
		this.aboutCopied = false;
		this.worked = this.pressable = null;
		this.tree.pause();
	}

	/** What changed since the last `settle`, to store and to take back. */
	changes(): { things: [string, Thing | undefined][]; about?: Fixed<About>; step: Step } {
		const step = this.tree.step();
		if (this.caught) {
			step.done = typedIn(this, step.done);
			step.undo = typedIn(this, step.undo);
		}
		keepUp(this);
		if (this.wasAbout) {
			diff(this.wasAbout, this.nowAbout, ['about'], step.done);
			diff(this.nowAbout, this.wasAbout, ['about'], step.undo);
		}
		return {
			things: this.tree.touched(),
			...(this.wasAbout && { about: this.nowAbout }),
			step
		};
	}

	settle(): void {
		this.caught = this.aboutCopied = false;
		this.wasAbout = null;
		this.worked = this.pressable = null;
		this.tree.settle();
	}

	rollback(): void {
		this.nowAbout = this.wasAbout ?? this.nowAbout;
		// Answers kept amid a step are of what is undone here.
		if (this.caught) this.worked = this.pressable = null;
		this.caught = this.aboutCopied = false;
		this.wasAbout = null;
		this.tree.rollback();
	}

	/** Lets someone in, or notes their new name. */
	join(id: string, name: string): NewEntry | undefined {
		const known = this.about.people.find((p) => p.id === id);
		if (known) {
			if (known.name !== name) this.editAbout().people.find((p) => p.id === id)!.name = name;
			return undefined;
		}
		this.editAbout().people.push({ id, name });
		return { who: name, by: id, text: { [ANYONE_ELSE]: say('joins the table') } };
	}

	viewer(id: string): Viewer {
		return { id, gm: !!this.about.people.find((p) => p.id === id)?.gm };
	}

	nameOf(id: string): string {
		return this.about.people.find((p) => p.id === id)?.name ?? id;
	}

	/** Their name as the log has it. */
	signed(id: string): string {
		return this.nameOf(id) + (this.viewer(id).gm ? ' (GM)' : '');
	}

	sees(person: string, id: string, within?: true): boolean {
		const t = this.tree.find(id);
		const v = this.viewer(person);
		return !!t && (within ? this.tree.opens(v, t) : this.tree.sees(v, t));
	}

	/**
	 * What this person sees marked, one thing on each map. The GM sees every mark that stands for
	 * someone, since it is by those that a press of theirs plays.
	 */
	marked(v: Viewer): Set<string> {
		const all = v.gm ? [v, ...this.about.people.map((p) => this.viewer(p.id))] : [v];
		return new Set(
			all.flatMap((p) =>
				[...this.tree.marks((t) => this.tree.onMap(p, t)).values()].map((t) => t.id)
			)
		);
	}

	/** A thing this person may see; one they may not is "gone", so a guessed id tells nothing. */
	seen(v: Viewer, id: string): Thing {
		const t = this.tree.get(id);
		if (!this.tree.sees(v, t)) throw new TableError(say('That is gone.'));
		return t;
	}

	/** A thing this person may change. */
	edited(v: Viewer, id: string): Thing {
		const t = this.seen(v, id);
		if (!this.tree.edits(v, t))
			throw new TableError(say("{thing} isn't yours to change.", { thing: t.name }));
		return t;
	}

	gmOnly(v: Viewer): void {
		if (!v.gm) throw new TableError(say('Only the GM can do that.'));
	}

	ownerOnly(v: Viewer): void {
		if (v.id !== this.about.owner) throw new TableError(say('Only the room’s owner can do that.'));
	}

	/** One log entry, asking for each reader's own line; none when nobody gets one. */
	tell(v: Viewer, line: (reader: Viewer) => Words | Line | undefined): NewEntry | undefined {
		const lineFor = (r: Viewer) => this.linked(r, line(r) ?? '');
		const other = lineFor({ id: ANYONE_ELSE, gm: false });
		const text: NewEntry['text'] = { [ANYONE_ELSE]: other };
		for (const { id } of this.about.people) {
			const own = lineFor(this.viewer(id));
			if (JSON.stringify(own) !== JSON.stringify(other)) text[id] = own;
		}
		if (!Object.values(text).some(Boolean)) return undefined;
		return { who: this.signed(v.id), by: v.id, text };
	}

	/** Words in which only what this person sees now is linked: of the rest its name is left. */
	private linked<T>(v: Viewer, words: T): T {
		return JSON.parse(JSON.stringify(words), (_, x) => {
			if (x?.p === undefined || !x.id) return x;
			const t = this.tree.find(x.id);
			return t && this.tree.sees(v, t) ? x : { p: x.p, v: x.v };
		});
	}

	/** The people who may, a newcomer among them. */
	readers(may: (r: Viewer) => boolean): Set<string> {
		const all = [...this.about.people.map((p) => p.id), ANYONE_ELSE].map((p) => this.viewer(p));
		return new Set(all.filter(may).map((r) => r.id));
	}

	/** Checked against what the page may send, since anyone can write to the socket by hand. */
	named(who: unknown, v: Viewer): Who {
		if (who === 'all') return 'all';
		const here = (p: unknown) => this.about.people.some((x) => x.id === p);
		if (!Array.isArray(who) || !who.every(here))
			throw new TableError(say('That names someone who is not here.'));
		// An owner can't lock themselves out of their own thing.
		return [...new Set<string>(v.gm ? who : [...who, v.id])].filter((p) => !this.viewer(p).gm);
	}

	handle(person: string, m: ClientMessage): Result {
		if (typeof m?.t !== 'string' || !Object.hasOwn(handlers, m.t))
			throw new TableError(say('This page is out of date: reload it.'));
		const handler = handlers[m.t] as (t: Table, v: Viewer, m: ClientMessage) => Result;
		const v = this.viewer(person);
		return handler(
			this,
			v,
			deep(() => ownWords(v, m))
		);
	}

	/**
	 * Takes back a step of this person's, or with `again` does it once more, except where
	 * someone has changed it since. False when nothing of it is left to change.
	 */
	takeBack(person: string, step: Kept, again: boolean): boolean {
		const [did, to] = again ? [step.undo, step.done] : [step.done, step.undo];
		const { tree } = this;
		const v = this.viewer(person);
		const things = tree.lift([...did, ...to]);
		const ops = revert({ things, about: this.about }, caughtUp(this, things, did), to).filter(
			(op) => !this.untrees(v, op)
		);
		const shown = ({ p: [root, id, key, field] }: Op) => {
			const t = root === 'things' && tree.find(id);
			if (!t) return false;
			if (key === 'visited') return tree.opens(v, t);
			if (key === 'x' || key === 'y' || key === 'marked') return tree.onMap(v, t);
			const f = t.fields.find((x) => x.id === field);
			return !!f && this.answers.shows(v, t, f);
		};
		if (!ops.length || (step.pressed && !ops.some(shown))) return false;
		// Of a press, what its rules did is no one's own, and what it did itself is still theirs.
		const itself = ({ p }: Op) =>
			p[2] === 'visited' ||
			p[2] === 'marked' ||
			(p[4] === 'value' && this.fieldAt(p)?.[1].kind === 'tree');
		for (const op of step.pressed ? ops.filter(itself) : ops) {
			// Whoever handed the room over no longer says who its GMs are.
			if (op.p[0] === 'about') op.p[1] === 'people' ? this.ownerOnly(v) : this.gmOnly(v);
			const t = tree.find(op.p[1]) && this.seen(v, op.p[1]);
			const may = { visited: () => tree.leads(v, t!), marked: () => tree.onMap(v, t!) };
			const own = t && (may[op.p[2] as keyof typeof may]?.() ?? tree.edits(v, t));
			if (t && !own && !tree.takes(v, t))
				throw new TableError(say("{thing} isn't yours to change any more.", { thing: t.name }));
		}
		const of = (root: string) => ops.filter((op: Op) => op.p[0] === root);
		tree.land(things, of('things'));
		for (const op of of('about')) apply({ about: this.editAbout() }, op);
		return true;
	}

	/** The field that an op of a step is about. */
	private fieldAt([root, id, , field]: Op['p']): [Thing, Field] | undefined {
		const t = root === 'things' ? this.tree.find(id) : undefined;
		const f = t?.fields.find((x) => x.id === field);
		return t && f && [t, f];
	}

	/**
	 * Whether it makes a field what it was before someone had it draw a table that this person may
	 * not read: as another kind it would offer them that table's rows by name.
	 */
	private untrees(v: Viewer, { p }: Op): boolean {
		const at = p[4] === 'kind' ? this.fieldAt(p) : undefined;
		const from = at?.[1].kind === 'tree' && tableOf(this.answers, ...at, []);
		return !!from && !this.answers.shows(v, ...from);
	}

	view(person: string): View {
		return viewOf(this, this.viewer(person));
	}

	/** The log lines this person may read. */
	linesFor(person: string, log: (NewEntry & { at: number; undone?: boolean })[]): LogEntry[] {
		const lines = log.flatMap((e) => {
			const line = lineOf(e, person);
			if (!line) return [];
			const { at, who, by, id, undone } = e;
			return [
				{
					...{ at, who, ...(id && { id }), ...(undone && { undone: true as const }) },
					...(by && !line.who && { by }),
					...line
				}
			];
		});
		// Some are old, and what they name may have been hidden since.
		return this.linked(this.viewer(person), lines);
	}
}
