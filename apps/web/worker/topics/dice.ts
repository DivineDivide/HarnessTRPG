import { dotCommand, fill, roll } from '../dice';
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
	const found = near[0] ?? (own.flatMap(has).length === 1 ? own.flatMap(has)[0] : undefined);
	return found && KIND[found.f.kind].fill(found.f, { table, v, thing: found.thing });
}

/** Rolls dice text; `title` names what was pressed, for those who may know. */
function rolled(
	table: Table,
	v: Viewer,
	text: string,
	from: Thing | undefined,
	title: (r: Viewer) => Words | undefined
): (r: Viewer) => Words | undefined {
	const command = fill(text, (name) => fieldNear(table, v, from, name));
	const { text: result, secret } = roll(command, table.about.dice, table.roller);
	return (r) => {
		if (secret && !r.gm && r.id !== v.id) return say('rolls in secret');
		const name = title(r);
		// A GM's Move that others can't see is rolled unseen; a player's shows its dice.
		if (name === undefined) return v.gm ? undefined : result;
		const full = name ? say('{thing}: {text}', { thing: name, text: result }) : result;
		return secret ? say('{roll} (secret)', { roll: full }) : full;
	};
}

/** The dice a Move rolls, as text; none while its field is hidden by its condition. */
export function diceOf(table: Table, t: Thing): string {
	const f = fieldOf(t, 'Dice');
	if (f?.kind !== 'text' || (f.showIf && table.answers.on(t, f) !== true)) return '';
	return String(valueOf(f)).trim();
}

/** One line for the press and all it did. Without dice it is for those who are told of a change. */
function pressed(
	table: Table,
	v: Viewer,
	did: Played | undefined,
	title: (r: Viewer) => Words | undefined,
	roll?: ReturnType<typeof rolled>
): Result {
	const log = table.tell(v, (r): Words | Line | undefined => {
		const text = did?.line(r);
		const first = roll?.(r);
		if (first)
			return {
				text: text ? say('{roll} · {did}', { roll: first, did: text }) : first,
				kind: 'dice'
			};
		const name = title(r);
		if (!name || !(text || did?.ran(r))) return text;
		const what = did?.failed ? say('{press} changed nothing', { press: name }) : name;
		return text ? joined([what, text]) : what;
	});
	if (did?.failed) return { log, reply: { t: 'error', message: did.line(v)! } };
	return { log, ...(did && { pressed: true, ...(!did.changed(v) && { unseen: true }) }) };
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
		return joined([column.name, typeof name === 'string' ? `${labelOf(f)} ${name}` : labelOf(f)]);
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
		const title = (r: Viewer) => {
			if (!tree.sees(r, t)) return undefined;
			// Alice rolling for Alice needs saying once.
			const named = text && by && by.name !== table.nameOf(v.id) && tree.sees(r, by);
			return named ? joined([link(by), link(t)]) : link(t);
		};
		const roll = text ? rolled(table, v, text, t, title) : undefined;
		const did = play(table, v, { press: { character: t.id, field: '' } });
		if (!roll) refuseIdle(did, v);
		return pressed(table, v, did, title, roll);
	},

	/** Dice typed by hand; `from` is the thing whose fields it may name. */
	roll(table: Table, v: Viewer, m: { text: string; from?: string }): Result {
		const from = m.from ? table.seen(v, m.from) : undefined;
		const text = dotCommand(cleanText(m.text), table.about.dice);
		const line = rolled(table, v, text, from, () => '');
		return { log: table.tell(v, (r) => ({ text: line(r)!, kind: 'dice' })) };
	},

	dice(table: Table, v: Viewer, m: { rules: DiceRules }): Result {
		table.gmOnly(v);
		if (!Object.hasOwn(DICE_RULES, m.rules)) throw new TableError(say('No such dice rules.'));
		table.editAbout().dice = m.rules;
		const line = say('rolls by {rules} from now on', { rules: say(DICE_RULES[m.rules]) });
		return { log: table.tell(v, () => line) };
	}
};
