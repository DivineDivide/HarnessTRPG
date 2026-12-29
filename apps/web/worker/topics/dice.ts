import { dotCommand, fill, put, roll } from '../dice';
import { came } from '../drawn';
import { fieldOf, labelOf, valueOf } from '../fields';
import { shownTo } from '../formulas';
import { KIND } from '../kinds';
import { cleanText, TableError } from '../limits';
import { joined, play, type Played } from '../play';
import { DICE_RULES, type DiceRules } from '../protocol';
import { columnsOf, rowsOf } from '../rows';
import { link, say, type Words } from '../say';
import type { Line } from '../protocol';
import type { Result, Table } from '../table';
import type { Thing, Viewer } from '../tree';
import { fieldOfKind, type On } from './kinds';
import { called } from './tables';

/**
 * A field by name: on the thing, then on what holds it, then on the roller's own character,
 * so one Move lying in the room serves every player.
 */
function fieldNear(table: Table, v: Viewer, from: Thing | undefined, name: string) {
	const { tree } = table;
	const has = (thing: Thing) => {
		const f = fieldOf(thing, name);
		return f && shownTo(table, thing, f)(v) ? [{ thing, f }] : [];
	};
	const near = from ? [from, ...tree.holders(from)].flatMap(has) : [];
	const own = tree.all().filter((t) => t.kind === 'character' && t.owner === v.id);
	return near[0] ?? (own.flatMap(has).length === 1 ? own.flatMap(has)[0] : undefined);
}

/** What was pressed, for those who may know: in one, and its parts for a roll that is drawn. */
interface Title {
	text: Words;
	parts: Words[];
}
type Titled = (r: Viewer) => Title | undefined;

/** Rolls dice text. Without a title it was typed, and everybody is told of it. */
function rolled(
	table: Table,
	v: Viewer,
	text: string,
	from: Thing | undefined,
	titled?: Titled
): (r: Viewer) => Line | undefined {
	const command = fill(text, (name) => {
		const at = fieldNear(table, v, from, name);
		return at && KIND[at.f.kind].fill(at.f, { table, v, thing: at.thing });
	});
	const { text: result, secret, drawn } = roll(command, table.about.dice, table.roller);
	return (r) => {
		if (secret && !r.gm && r.id !== v.id)
			return { text: say('rolls in secret'), kind: 'dice', roll: { faces: [], hidden: true } };
		const title = titled?.(r);
		// A GM's Move that others can't see is rolled unseen; a player's shows its dice.
		if (titled && !title && v.gm) return undefined;
		const full = title ? say('{thing}: {text}', { thing: title.text, text: result }) : result;
		return {
			text: secret ? say('{roll} (secret)', { roll: full }) : full,
			kind: 'dice',
			roll: { ...(title && { title: title.parts }), ...drawn, ...(secret && { secret }) }
		};
	};
}

/** A text field of a Move that only shapes its press; blank while its condition hides it. */
function wordsOf(table: Table, t: Thing, label: string): string {
	const f = fieldOf(t, label);
	if (f?.kind !== 'text' || (f.showIf && table.answers.on(t, f) !== true)) return '';
	return String(valueOf(f)).trim();
}

/** The dice a Move rolls, as text. */
export const diceOf = (table: Table, t: Thing): string => wordsOf(table, t, 'Dice');

/**
 * What a Move says came of its press, read once its rules have run: `{Total}` in its Result. It
 * is for those who are shown every field it names, and its own words for who may look inside it.
 */
function resultOf(table: Table, v: Viewer, id: string): (r: Viewer) => string | undefined {
	const t = table.tree.get(id);
	const text = wordsOf(table, t, 'Result');
	if (!text) return () => undefined;
	const may = /^\{[^{}]*\}$/.test(text) ? [] : [shownTo(table, t, fieldOf(t, 'Result'))];
	const result = put(text, (name) => {
		const at = fieldNear(table, v, t, name);
		if (at) may.push(shownTo(table, at.thing, at.f));
		return at && KIND[at.f.kind].fill(at.f, { table, v, thing: at.thing });
	});
	return (r) => (may.every((shows) => shows(r)) ? result : undefined);
}

/** One line for the press and all it did. Without dice it is for those who are told of a change. */
function pressed(
	table: Table,
	v: Viewer,
	did: Played,
	titled: Titled,
	roll?: ReturnType<typeof rolled>,
	result: ReturnType<typeof resultOf> = () => undefined
): Result {
	const log = table.tell(v, (r): Words | Line | undefined => {
		const title = titled(r);
		const text = did.line(r);
		const first = roll?.(r);
		if (first) {
			const { faces, hidden } = first.roll!;
			const out = hidden ? undefined : result(r);
			return {
				...first,
				text: text ? say('{roll} · {did}', { roll: first.text, did: text }) : first.text,
				roll: {
					...first.roll!,
					...(out !== undefined && came(faces, out)),
					...(text && { did: did.rows(r) })
				}
			};
		}
		if (did.failed)
			return title && text
				? joined([say('{press} changed nothing', { press: title.text }), text])
				: text;
		const drawn = did.drawn(r, result(r));
		if (!text && !(title && did.ran(r))) return undefined;
		const all = title && text ? joined([title.text, text]) : (title?.text ?? text!);
		if (!drawn) return all;
		return {
			// Of a roll that changed nothing, this is all there is to read.
			text: text || !drawn.out ? all : say('{thing}: {text}', { thing: all, text: drawn.out }),
			kind: 'dice',
			roll: { ...(title && { title: title.parts }), ...drawn }
		};
	});
	if (did.failed) return { log, reply: { t: 'error', message: did.line(v)! } };
	return { log, pressed: true, ...(!did.changed(v) && { unseen: true }) };
}

/** A press that comes to nothing, as far as its presser may know, is none: nothing hidden ran. */
function refuseIdle(did: Played, v: Viewer): void {
	if (!did.failed && !did.ran(v))
		throw new TableError(say("None of its rules' conditions hold now."));
}

/** A button in one row of a table, which only whoever may change the table is shown. */
function pressRow(table: Table, v: Viewer, m: On & { row?: string; column?: string }): Result {
	const [thing, f] = fieldOfKind(table, v, m, 'table');
	const row = rowsOf(f).find((x) => x.id === m.row);
	const column = columnsOf(f).find((c) => c.id === m.column && c.kind === 'button');
	if (!row || !column) throw new TableError(say('That is gone.'));
	const at = { table: f.id, row };
	const { dead } = table.buttons.does(v, thing, false, column.id, at);
	if (dead) throw new TableError(dead);
	const { answers } = table;
	const press = { character: thing.id, field: f.id, column: column.id, row: row.id };
	const did = play(table, v, { press });
	refuseIdle(did, v);
	return pressed(table, v, did, (r) => {
		if (!table.tree.edits(r, thing)) return undefined;
		const name = called({ answers, t: thing, f, r: row }, r);
		const at = typeof name === 'string' ? `${labelOf(f)} ${name}` : labelOf(f);
		return { text: joined([column.name, at]), parts: [column.name, at] };
	});
}

export const dice = {
	/** A Move's dice and all the rules that hear it; or with a `field`, a button in a row there. */
	press(
		table: Table,
		v: Viewer,
		m: { id: string; field?: string; row?: string; column?: string }
	): Result {
		if (m.field !== undefined) return pressRow(table, v, { ...m, field: m.field });
		const { tree } = table;
		const t = table.seen(v, m.id);
		if (!tree.uses(v, t))
			throw new TableError(say("{thing} isn't yours to use.", { thing: t.name }));
		const text = diceOf(table, t);
		const { dead } = table.buttons.does(v, t, !!text);
		if (dead) throw new TableError(dead);
		const by = tree.holders(t).find((h) => h.kind === 'character');
		const titled: Titled = (r) => {
			if (!tree.sees(r, t)) return undefined;
			// Alice rolling for Alice needs saying once.
			const whose = by && by.name !== table.nameOf(v.id) && tree.sees(r, by) ? [link(by)] : [];
			return {
				text: text ? joined([...whose, link(t)]) : link(t),
				parts: [link(t), ...whose]
			};
		};
		const roll = text ? rolled(table, v, text, t, titled) : undefined;
		const did = play(table, v, { press: { character: t.id, field: '' } });
		if (!roll) refuseIdle(did, v);
		return pressed(table, v, did, titled, roll, did.failed ? undefined : resultOf(table, v, t.id));
	},

	/** Dice typed by hand; `from` is the thing whose fields it may name. */
	roll(table: Table, v: Viewer, m: { text: string; from?: string }): Result {
		const from = m.from ? table.seen(v, m.from) : undefined;
		const text = dotCommand(cleanText(m.text), table.about.dice);
		return { log: table.tell(v, rolled(table, v, text, from)) };
	},

	dice(table: Table, v: Viewer, m: { rules: DiceRules }): Result {
		table.gmOnly(v);
		if (!Object.hasOwn(DICE_RULES, m.rules)) throw new TableError(say('No such dice rules.'));
		table.editAbout().dice = m.rules;
		const line = say('rolls by {rules} from now on', { rules: say(DICE_RULES[m.rules]) });
		return { log: table.tell(v, () => line) };
	}
};
