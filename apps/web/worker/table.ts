import { dotCommand, fairDice, fill, roll, type Roller } from './dice';
import {
	DICE_RULES,
	type ClientMessage,
	type DiceRules,
	type LogEntry,
	type ServerMessage,
	type View,
	type ViewThing
} from './protocol';
import {
	cleanKey,
	cleanName,
	cleanText,
	LIMITS,
	readSystem,
	writeSystem,
	type SystemFile
} from './system';
import {
	fieldOf,
	GM,
	KINDS,
	TableError,
	Tree,
	type Field,
	type Kind,
	type Thing,
	type Viewer,
	type Who
} from './tree';

/** Everything a room keeps between restarts, apart from its log. */
export interface TableSave {
	gm: string;
	people: string[];
	discord: string;
	dice: DiceRules;
	root: string;
	things: Thing[];
}

/** A log line in each reader's own words, so none names a thing its reader may not see. */
export interface NewEntry {
	who: string;
	/** By person; "*" is anyone else, and an empty text sends that person nothing. */
	text: Record<string, string>;
	roll?: boolean;
}

export interface Result {
	reply?: ServerMessage;
	log?: NewEntry[];
	/** A thing to open on the screen of everyone who sees it. */
	show?: string;
	/** A table to keep as a system. */
	save?: SystemFile;
}

const ANYONE_ELSE = '*';
const KIND_NAMES: Record<Kind, string> = {
	room: 'a room',
	scene: 'a scene',
	character: 'a character',
	move: 'a Move',
	backpack: 'a backpack',
	item: 'an item',
	note: 'a note'
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const NUMBER = /^[-−]?\d+(\.\d+)?$/;
const OF_MAX = /^([-−]?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/;
const CHANGE = /^[-−+]\s*\d+(\.\d+)?$/;
const toNumber = (text: string) => {
	const n = Number(text.replace('−', '-').replace(/\s/g, ''));
	if (!Number.isFinite(n)) throw new TableError('That number is too big.');
	return n;
};

/** What was typed: 12 is a number, 12/15 a number with a most, anything else text. */
function readTyped(text: string): Omit<Field, 'key'> {
	const t = text.trim();
	const of = OF_MAX.exec(t);
	if (of) return { value: toNumber(of[1]), max: toNumber(of[2]) };
	return { value: NUMBER.test(t) ? toNumber(t) : text };
}

/** A picture loads in every player's browser, so it may not reach into their own network. */
const PICTURE = /^(https:\/\/|\/(?!\/))/;

/** The line this person gets, if any. */
export function readEntry(e: NewEntry, person: string): string | undefined {
	const key = Object.hasOwn(e.text, person) ? person : ANYONE_ELSE;
	return e.text[key] || undefined;
}

export class Table {
	/** Fair dice; a test passes the faces it wants. */
	roller: Roller = fairDice;
	private readonly tree: Tree;
	private dice: DiceRules;
	private discord: string;
	private readonly people: string[];

	constructor(private readonly save: TableSave) {
		this.tree = new Tree(save.root, save.things);
		this.dice = save.dice;
		this.discord = save.discord;
		this.people = [...save.people];
	}

	/** A new table set as a system's file says; whoever makes it is its GM. */
	static create(file: unknown, gm: string): Table {
		const { tree, dice } = readSystem(file);
		const things = tree.all();
		return new Table({ gm, people: [gm], discord: '', dice, root: tree.rootId, things });
	}

	saved(): TableSave {
		return {
			gm: this.save.gm,
			people: this.people,
			discord: this.discord,
			dice: this.dice,
			root: this.tree.rootId,
			things: this.tree.all()
		};
	}

	join(person: string): NewEntry[] {
		if (this.people.includes(person)) return [];
		this.people.push(person);
		return [{ who: capital(person), text: { [ANYONE_ELSE]: 'joins the table' } }];
	}

	private viewer(id: string): Viewer {
		return { id, gm: id === this.save.gm };
	}

	sees(person: string, id: string): boolean {
		return this.tree.sees(this.viewer(person), this.tree.get(id));
	}

	/** A thing this person may see; one they may not is "gone", so a guessed id tells nothing. */
	private seen(v: Viewer, id: string): Thing {
		const t = this.tree.get(id);
		if (!this.tree.sees(v, t)) throw new TableError('That is gone.');
		return t;
	}

	private edited(v: Viewer, id: string): Thing {
		const t = this.seen(v, id);
		if (!this.tree.edits(v, t)) throw new TableError(`${t.name} isn't yours to change.`);
		return t;
	}

	private gmOnly(v: Viewer): void {
		if (!v.gm) throw new TableError('Only the GM can do that.');
	}

	/** One entry, asking for each reader's own line. */
	private tell(v: Viewer, line: (reader: Viewer) => string | undefined, roll?: true): NewEntry[] {
		const other = line({ id: ANYONE_ELSE, gm: false }) ?? '';
		const text: Record<string, string> = { [ANYONE_ELSE]: other };
		for (const p of this.people) {
			const own = line(this.viewer(p)) ?? '';
			if (own !== other) text[p] = own;
		}
		if (!Object.values(text).some(Boolean)) return [];
		return [{ who: capital(v.id) + (v.gm ? ' (GM)' : ''), text, ...(roll && { roll }) }];
	}

	/** Checked against what the page may send, since anyone can write to the socket by hand. */
	private named(who: unknown, v: Viewer): Who {
		if (who === 'all') return 'all';
		if (!Array.isArray(who) || who.some((p) => !this.people.includes(p)))
			throw new TableError('That names someone who is not here.');
		// An owner can't lock themselves out of their own thing.
		return [...new Set(v.gm ? who : [...who, v.id])].filter((p) => p !== this.save.gm);
	}

	private names(who: Who, nobody: string): string {
		if (who === 'all') return 'everyone';
		return who.length ? who.map(capital).join(', ') : nobody;
	}

	handle(person: string, m: ClientMessage): Result {
		const v = this.viewer(person);
		const { tree } = this;
		switch (m.t) {
			case 'add': {
				const parent = this.edited(v, m.parent);
				if (!KINDS.includes(m.kind) || m.kind === 'room')
					throw new TableError('There is no such kind of thing.');
				const t = tree.add(m.kind, `New ${m.kind === 'move' ? 'Move' : m.kind}`, parent);
				const text = `adds ${KIND_NAMES[t.kind]} to ${parent.name}`;
				return {
					reply: { t: 'made', id: t.id },
					log: this.tell(v, (r) => (tree.sees(r, t) ? text : undefined))
				};
			}
			case 'move':
				return this.move(v, m.id, m.to, m.x, m.y);
			case 'copy': {
				const from = this.edited(v, m.id);
				if (from.parent) this.edited(v, from.parent);
				const t = tree.copy(from);
				return {
					reply: { t: 'made', id: t.id },
					log: this.tell(v, (r) => (tree.sees(r, t) ? `copies ${t.name}` : undefined))
				};
			}
			case 'remove': {
				const t = this.edited(v, m.id);
				const log = this.tell(v, (r) => (tree.sees(r, t) ? `removes ${t.name}` : undefined));
				tree.remove(t);
				return { log };
			}
			case 'rename': {
				const t = this.edited(v, m.id);
				const [was, now] = [t.name, cleanName(m.name)];
				if (was === now) return {};
				t.name = now;
				return { log: this.tell(v, (r) => (tree.sees(r, t) ? `${was} is now ${now}` : undefined)) };
			}
			case 'field':
				return this.field(v, this.edited(v, m.id), cleanKey(m.key), m.value);
			case 'owner': {
				const t = this.edited(v, m.id);
				if (!t.parent) throw new TableError('The room is the GM’s.');
				if (m.owner === GM) this.gmOnly(v);
				else if (m.owner !== null && !this.people.includes(m.owner))
					throw new TableError('That names someone who is not here.');
				if (m.owner === null) delete t.owner;
				else t.owner = m.owner === this.save.gm ? GM : m.owner;
				const owner = tree.ownerOf(t);
				const whose = !owner ? 'nobody' : owner === GM ? 'the GM' : capital(owner);
				const text = `${t.name} now belongs to ${whose}`;
				return { log: this.tell(v, (r) => (tree.sees(r, t) ? text : undefined)) };
			}
			case 'seen': {
				const t = this.edited(v, m.id);
				if (!t.parent) throw new TableError('Everyone here sees the room.');
				const saw = this.readers((r) => tree.sees(r, t));
				const who = this.named(m.who, v);
				if (who === 'all') delete t.seen;
				else t.seen = who;
				const text = `${t.name} is seen by ${this.names(who, 'the GM only')}`;
				const line = (r: Viewer) => {
					if (r.gm || r.id === v.id) return text;
					return tree.sees(r, t) && !saw.has(r.id) ? `shows ${t.name}` : undefined;
				};
				return { log: this.tell(v, line) };
			}
			case 'open': {
				const t = this.edited(v, m.id);
				if (!t.parent) throw new TableError('Everyone here sees the room.');
				const opened = this.readers((r) => tree.opens(r, t));
				t.open = this.named(m.who, v);
				const text = `${t.name} is opened by ${this.names(t.open, 'its owner only')}`;
				const line = (r: Viewer) => {
					if (r.gm || r.id === v.id) return text;
					return tree.opens(r, t) && !opened.has(r.id) ? `opens ${t.name}` : undefined;
				};
				return { log: this.tell(v, line) };
			}
			case 'show': {
				this.gmOnly(v);
				const t = this.seen(v, m.id);
				if (!this.people.some((p) => p !== v.id && tree.sees(this.viewer(p), t)))
					throw new TableError(`Nobody else sees ${t.name} yet: change "Seen by" first.`);
				const log = this.tell(v, (r) => (tree.sees(r, t) ? `shows ${t.name}` : undefined));
				return { show: t.id, log };
			}
			case 'press': {
				const t = this.seen(v, m.id);
				if (!tree.uses(v, t)) throw new TableError(`${t.name} isn't yours to use.`);
				const text = String(fieldOf(t, 'Dice')?.value ?? '');
				if (!text.trim()) throw new TableError(`${t.name} has no dice.`);
				const by = tree.holders(t).find((h) => h.kind === 'character');
				return this.rolled(v, text, t, (r) => {
					if (!tree.sees(r, t)) return undefined;
					// Alice rolling for Alice needs saying once.
					const named = by && by.name !== capital(v.id) && tree.sees(r, by);
					return named ? `${by.name} · ${t.name}` : t.name;
				});
			}
			case 'roll': {
				const from = m.from ? this.seen(v, m.from) : undefined;
				return this.rolled(v, dotCommand(cleanText(m.text), this.dice), from, () => '');
			}
			case 'dice': {
				this.gmOnly(v);
				if (!Object.hasOwn(DICE_RULES, m.rules)) throw new TableError('No such dice rules.');
				this.dice = m.rules;
				return { log: this.tell(v, () => `rolls by ${DICE_RULES[m.rules]} from now on`) };
			}
			case 'discord': {
				this.gmOnly(v);
				const link = cleanText(m.link).trim();
				if (link && !/^https:\/\/\S+$/.test(link))
					throw new TableError('A link starts with https://.');
				this.discord = link;
				return { log: [] };
			}
			case 'save': {
				this.gmOnly(v);
				return { save: writeSystem(tree, this.dice) };
			}
			case 'export': {
				this.gmOnly(v);
				const json = JSON.stringify(writeSystem(tree, this.dice), null, '\t');
				return { reply: { t: 'file', name: tree.get(tree.rootId).name, json } };
			}
			default:
				throw new TableError('This page is out of date: reload it.');
		}
	}

	private readers(may: (r: Viewer) => boolean): Set<string> {
		const all = [...this.people, ANYONE_ELSE].map((p) => this.viewer(p));
		return new Set(all.filter(may).map((r) => r.id));
	}

	private move(v: Viewer, id: string, toId: string, x?: number, y?: number): Result {
		const { tree } = this;
		const t = this.seen(v, id);
		const to = this.seen(v, toId);
		if (!tree.takes(v, t)) throw new TableError(`${t.name} isn't yours to move.`);
		const shut = tree.edits(v, t) ? undefined : tree.closedInside(v, t);
		if (shut) throw new TableError(`${shut.name} is closed, so only the GM can hand it over.`);
		const from = tree.get(t.parent!);
		// Seeing a thing doesn't mean seeing its holder: a player's own character may stand in a
		// hidden scene, and its name must not reach the log.
		const saw = this.readers((r) => tree.sees(r, t) && tree.sees(r, from));
		tree.move(t, to, x === undefined || y === undefined ? undefined : { x, y });
		if (from === to) return { log: [] };
		const line = (r: Viewer) => {
			const sees = tree.sees(r, t) && tree.sees(r, to);
			if (sees && saw.has(r.id)) return `moves ${t.name} from ${from.name} to ${to.name}`;
			if (sees) return `puts ${t.name} in ${to.name}`;
			return saw.has(r.id) ? `takes ${t.name}` : undefined;
		};
		return { log: this.tell(v, line) };
	}

	private field(v: Viewer, t: Thing, key: string, typed: string | null): Result {
		const f = fieldOf(t, key);
		// Bob changing Bob needs saying once.
		const whose = t.name === capital(v.id) ? '' : `${t.name}: `;
		let text: string;
		if (typed === null) {
			if (!f) throw new TableError(`${t.name} has no ${key}.`);
			t.fields.splice(t.fields.indexOf(f), 1);
			text = `${t.name} has no ${f.key} any more`;
		} else if (!f) {
			if (t.fields.length >= LIMITS.fields)
				throw new TableError(`A thing holds at most ${LIMITS.fields} fields.`);
			const made: Field = { key, ...readTyped(cleanText(typed)) };
			t.fields.push(made);
			text = `${whose}${key}${typeof made.value === 'number' ? ` ${made.value}` : ' added'}`;
		} else if (typeof f.value === 'number') {
			const change = CHANGE.test(typed.trim());
			const now = change ? { value: f.value + toNumber(typed.trim()) } : readTyped(typed);
			if (typeof now.value !== 'number')
				throw new TableError(`${f.key} is a number: type 7, -7 or 7/10.`);
			text = `${whose}${f.key} ${f.value} → ${now.value}`;
			if (now.value === f.value && !('max' in now)) return {};
			Object.assign(f, now);
		} else {
			const now = cleanText(typed);
			if (now === f.value) return {};
			f.value = now;
			text = `${whose}${f.key} changed`;
		}
		return { log: this.tell(v, (r) => (this.tree.opens(r, t) ? text : undefined)) };
	}

	/** Rolls dice text; `title` names what was pressed, for those who may know. */
	private rolled(
		v: Viewer,
		text: string,
		from: Thing | undefined,
		title: (r: Viewer) => string | undefined
	): Result {
		const command = fill(text, (name) => this.fieldNear(v, from, name));
		const { text: result, secret } = roll(command, this.dice, this.roller);
		const line = (r: Viewer) => {
			if (secret && !r.gm && r.id !== v.id) return 'rolls in secret';
			const name = title(r);
			// A GM's Move that others can't see is rolled unseen; a player's shows its dice.
			if (name === undefined) return v.gm ? undefined : result;
			return (name && `${name}: `) + result + (secret ? ' (secret)' : '');
		};
		return { log: this.tell(v, line, true) };
	}

	/**
	 * A field by name: on the thing, then on what holds it, then on the roller's own character,
	 * so one Move lying in the room serves every player.
	 */
	private fieldNear(v: Viewer, from: Thing | undefined, name: string): string | undefined {
		const { tree } = this;
		const near = from ? [from, ...tree.holders(from)].filter((t) => tree.opens(v, t)) : [];
		const own = tree
			.all()
			.filter((t) => t.kind === 'character' && t.owner === v.id && fieldOf(t, name));
		const t = near.find((t) => fieldOf(t, name)) ?? (own.length === 1 ? own[0] : undefined);
		const f = t && fieldOf(t, name);
		return f && String(f.value);
	}

	view(person: string, online: string[]): View {
		const v = this.viewer(person);
		const { tree } = this;
		return {
			me: v,
			gm: this.save.gm,
			people: this.people.map((id) => ({ id, online: online.includes(id) })),
			room: tree.rootId,
			dice: this.dice,
			discord: this.discord,
			things: tree
				.all()
				.filter((t) => tree.sees(v, t))
				.map((t) => this.thingView(v, t))
		};
	}

	private thingView(v: Viewer, t: Thing): ViewThing {
		const { tree } = this;
		const holder = t.parent ? tree.get(t.parent) : undefined;
		const inView = holder && tree.opens(v, holder);
		const inside = tree.opens(v, t);
		const edit = tree.edits(v, t);
		const picture = String(fieldOf(t, 'Picture')?.value ?? '');
		return {
			id: t.id,
			kind: t.kind,
			name: t.name,
			parent: holder && (inView ? holder.id : tree.rootId),
			...(inView && { x: t.x, y: t.y }),
			owner: tree.ownerOf(t),
			picture: PICTURE.test(picture) ? picture : undefined,
			inside,
			fields: inside ? t.fields : [],
			edit,
			take: tree.takes(v, t),
			use: tree.uses(v, t),
			...(edit && t.parent && { ownerSet: !!t.owner, seen: t.seen ?? 'all', open: tree.openTo(t) })
		};
	}

	/** The log lines this person may read. */
	static linesFor(person: string, log: (NewEntry & { id: number; at: number })[]): LogEntry[] {
		return log.flatMap((e) => {
			const text = readEntry(e, person);
			return text ? [{ id: e.id, at: e.at, who: e.who, text, ...(e.roll && { roll: true }) }] : [];
		});
	}
}
