// A person's own Claude in a room: the key that lets it in, the draft it works on, and what a
// player's waits for a GM to agree to. A draft is a list of the messages a page sends, done by
// their own handlers as that person, so nothing here says again who may do what.
import { equal } from 'engine/sync';
import { CAPS } from './caps';
import { labelOf } from './fields';
import { TableError } from './limits';
import type { Ask, ClientMessage, ServerMessage } from './protocol';
import { say, type Words } from './say';
import { readEntry, type NewEntry, type Result, type Table } from './table';
import { sameIds, type Thing, type Viewer } from './tree';

/**
 * What a draft may hold. Everything else is refused until it is listed: what is played, such as a
 * press, a mark or a turn, what says who may see, own, open or lead, and what leaves the room.
 */
const DRAFTED: ReadonlySet<string> = new Set<ClientMessage['t']>([
	'add',
	'move',
	'copy',
	'remove',
	'rename',
	'offMap',
	'field',
	'addField',
	'removeField',
	'renameField',
	'fieldKind',
	'bar',
	'choices',
	'tick',
	'boxes',
	'tag',
	'untag',
	'formula',
	'place',
	'addFields',
	'clear',
	'addTab',
	'renameTab',
	'moveTab',
	'removeTab',
	'keepTemplate',
	'dropTemplate',
	'addFrom',
	'addRow',
	'offers',
	'takeRow',
	'pickRow',
	'unfollow',
	'cell',
	'fillRows',
	'tickCell',
	'tagCell',
	'untagCell',
	'moveRow',
	'removeRow',
	'readyTable',
	'addColumn',
	'renameColumn',
	'columnKind',
	'columnBoxes',
	'columnChoices',
	'columnFormula',
	'moveColumn',
	'removeColumn',
	'drawFrom',
	'treeFrom',
	'hang',
	'cards',
	'pages',
	'cardPlace',
	'addRule',
	'removeRule',
	'ruleWhen',
	'ruleText'
]);
/** Lines of a landed draft that the log repeats. */
const LOGGED = 3;
const DRAFT = /^[\w-]{8,40}$/;

/** Refused at one of its changes, counted from 0. */
export class DraftError extends TableError {
	constructor(
		said: Words,
		readonly at: number
	) {
		super(said);
	}
}

/** What a draft did to a table that nobody has kept or undone yet. */
export interface Ran {
	result: Result;
	/** What each change says to this reader; empty for one that only asked. */
	lines: (reader: string) => Words[];
	replies: (ServerMessage | null)[];
}

/** A change the log keeps quiet about still has to be shown to whoever agrees to it. */
function quiet(m: ClientMessage, was: Looks | undefined, now: Looks | undefined): Words {
	if (!was || !now || equal(was, now)) return '';
	const { name: thing, tabs } = now.thing;
	if (m.t === 'move') return say('{thing} moves on its map', { thing });
	if (tabs && /Tab$/.test(m.t))
		return say('{thing}: its tabs are now {tabs}', {
			thing,
			tabs: tabs.map((x) => x.name).join(', ')
		});
	// A sheet's first place gives all on it one, so only what the change is of counts.
	const one = 'field' in m ? [m.field] : [];
	const of = m.t === 'place' ? m.at.map((x) => x?.id) : m.t === 'clear' ? m.ids : one;
	const before = partsOf(was);
	const what = [...partsOf(now)]
		.filter(([id, x]) => of.includes(id) && !equal(before.get(id)?.look, x.look))
		.map(([, x]) => x.name)
		.join(', ');
	return what
		? say('{thing}: another look or place for {what}', { thing, what })
		: say('{thing}: another look or layout', { thing });
}

/** A thing, and where what it holds stands on its sheet, which that keeps itself. */
interface Looks {
	thing: Thing;
	held: { id: string; name: string; spot: Thing['spot'] }[];
}

const partsOf = ({ thing, held }: Looks) =>
	new Map<string, { name: string; look: unknown }>([
		...thing.fields.map((f) => [f.id, { name: labelOf(f), look: f }] as const),
		...held.map(({ id, name, spot }) => [id, { name, look: spot }] as const)
	]);

/** Each once, with how often it is said: whoever agrees to fifty copies should see that. */
export function distinct(lines: Words[]): Words[] {
	const often = new Map<string, { what: Words; n: number }>();
	for (const what of lines.filter(Boolean)) {
		const key = JSON.stringify(what);
		often.set(key, { what, n: (often.get(key)?.n ?? 0) + 1 });
	}
	return [...often.values()].map(({ what, n }) =>
		n > 1 ? say('{what} ({n} times)', { what, n }) : what
	);
}

const joined = (lines: Words[]): Words => {
	const [first, ...rest] = lines;
	return rest.length ? say('{a}; {b}', { a: first, b: joined(rest) }) : first;
};

/** Does a draft as this person, all of it or none. `seed` settles the ids of what it makes. */
export function run(table: Table, person: string, seed: string, list: unknown): Ran {
	if (!Array.isArray(list) || !list.length || list.length > CAPS.draft)
		throw new TableError(say('A draft holds 1 to {n} changes.', { n: CAPS.draft }));
	const said: (NewEntry | Words)[] = [];
	const replies = list.map((m: ClientMessage, at) => {
		try {
			if (!DRAFTED.has(m?.t)) throw new TableError(say("A draft can't hold that."));
			const find = (): Looks | undefined => {
				const thing = 'id' in m ? table.tree.find(m.id ?? '') : undefined;
				if (!thing) return undefined;
				const sheet = m.t === 'place' || m.t === 'clear';
				const held = sheet ? table.tree.children(thing.id) : [];
				return { thing, held: held.map(({ id, name, spot }) => ({ id, name, spot })) };
			};
			const was = find();
			const { log, reply } = sameIds(`${seed} ${at}`, () => table.handle(person, m));
			said.push(log ?? quiet(m, was, find()));
			table.pause();
			return reply ?? null;
		} catch (e) {
			throw e instanceof TableError ? new DraftError(e.said, at) : e;
		}
	});
	const log = table.tell(table.viewer(person), ({ id }) => {
		const own = distinct(said.map((x) => (isEntry(x) && readEntry(x, id)) || ''));
		if (!own.length) return undefined;
		const what = joined(own.slice(0, LOGGED));
		const n = own.length - LOGGED;
		return say('with an agent: {what}', {
			what: n > 0 ? say('{what}; and {n} more', { what, n }) : what
		});
	});
	return {
		result: log ? { log } : {},
		lines: (reader) => said.map((x) => (isEntry(x) ? (readEntry(x, reader) ?? '') : x)),
		replies
	};
}

const isEntry = (x: NewEntry | Words): x is NewEntry => typeof x === 'object' && 'who' in x;

/** A draft waiting for a GM, or what came of it, which its maker still has to hear. */
interface Waiting {
	id: string;
	at: number;
	asked: string;
	/** What would change, worded for a GM and for its maker. */
	gm: Words[];
	own: Words[];
	came?: Ask['came'];
}

export interface Draft {
	draft: string;
	list: ClientMessage[];
}

/** By what its landing is found again. A page's own message ids may not begin so. */
export const BY_CLAUDE = 'claude ';
export const landing = (person: string, draft: string) => `${BY_CLAUDE}${person} ${draft}`;

const ASK = 'ask ';
const KEYS = 'claude keys';
const SECRET = 'claude secret';

/** The keys and what waits, in the room's storage and never in its table: no undo brings a key back. */
export class Claudes {
	private asks: Map<string, Waiting> | null = null;

	constructor(private readonly kv: SyncKvStorage) {}

	private get keys(): Record<string, string> {
		return this.kv.get<Record<string, string>>(KEYS) ?? {};
	}

	/** Lets in whoever holds the key with this hash, in place of who did before; null lets nobody. */
	let(person: string, hash: string | null): void {
		const { [person]: _, ...rest } = this.keys;
		this.kv.put(KEYS, hash ? { ...rest, [person]: hash } : rest);
	}

	has(person: string): boolean {
		return Object.hasOwn(this.keys, person);
	}

	whose(hash: string): string | undefined {
		return Object.entries(this.keys).find(([, x]) => x === hash)?.[0];
	}

	/** Holds a secret, or the ids of a draft could be chosen by choosing its name. */
	seed(person: string, draft: unknown): string {
		if (typeof draft !== 'string' || !DRAFT.test(draft))
			throw new TableError(say("A draft can't hold that."));
		let secret = this.kv.get<string>(SECRET);
		if (!secret) this.kv.put(SECRET, (secret = crypto.randomUUID()));
		return `${secret} ${person} ${draft}`;
	}

	private get waiting(): Map<string, Waiting> {
		return (this.asks ??= new Map(
			[...this.kv.list<Waiting>({ prefix: ASK })].map(([k, x]) => [k.slice(ASK.length), x])
		));
	}

	/** One waits for each person: a new one takes the old one's place. */
	ask(person: string, x: Omit<Waiting, 'at' | 'came'>, draft: Draft): void {
		if (JSON.stringify(draft).length > CAPS.asking)
			throw new TableError(say('That is too much to ask at once. Ask for it in parts.'));
		this.note(person, { ...x, at: Date.now() });
		this.kv.put(`draft ${person}`, draft);
	}

	private note(person: string, x: Waiting): void {
		this.kv.put(ASK + person, x);
		this.waiting.set(person, x);
	}

	asked(person: string, id: string): boolean {
		return this.waiting.get(person)?.id === id;
	}

	/** The one waiting under this id, whoever's Claude asks. */
	find(id: unknown): { person: string; draft: Draft } {
		for (const [person, x] of this.waiting)
			if (x.id === id && !x.came) return { person, draft: this.kv.get<Draft>(`draft ${person}`)! };
		throw new TableError(say('That is gone.'));
	}

	settle(person: string, came: Ask['came']): void {
		this.note(person, { ...this.waiting.get(person)!, came });
		this.kv.delete(`draft ${person}`);
	}

	/** Its maker takes it back, or has heard what came of it. */
	drop(person: string, id: unknown): void {
		if (this.waiting.get(person)?.id !== id) throw new TableError(say('That is gone.'));
		this.waiting.delete(person);
		this.kv.delete(ASK + person);
		this.kv.delete(`draft ${person}`);
	}

	/** What this person is shown: a GM all that waits, anyone their own with what came of it. */
	shown(v: Viewer): Ask[] {
		return [...this.waiting]
			.sort(([, a], [, b]) => a.at - b.at)
			.flatMap(([who, { id, at, asked, gm, own, came }]) =>
				who === v.id || (v.gm && !came)
					? [{ id, who, at, asked, lines: v.gm ? gm : own, ...(came && { came }) }]
					: []
			);
	}

	/** Forgets what it read, for a room that is emptied. */
	clear(): void {
		this.asks = null;
	}
}
