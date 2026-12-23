import { dotCommand, fill, roll } from '../dice';
import { fieldOf, valueOf } from '../fields';
import { shownTo } from '../formulas';
import { KIND } from '../kinds';
import { cleanText, TableError } from '../limits';
import { DICE_RULES, type DiceRules } from '../protocol';
import { say, type Words } from '../say';
import type { Result, Table } from '../table';
import type { Thing, Viewer } from '../tree';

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
	title: (r: Viewer) => string | undefined
): Result {
	const command = fill(text, (name) => fieldNear(table, v, from, name));
	const { text: result, secret } = roll(command, table.about.dice, table.roller);
	const line = (r: Viewer): Words | undefined => {
		if (secret && !r.gm && r.id !== v.id) return say('rolls in secret');
		const name = title(r);
		// A GM's Move that others can't see is rolled unseen; a player's shows its dice.
		if (name === undefined) return v.gm ? undefined : result;
		const full = (name && `${name}: `) + result;
		return secret ? say('{roll} (secret)', { roll: full }) : full;
	};
	return { log: table.tell(v, line, true) };
}

export const dice = {
	press(table: Table, v: Viewer, m: { id: string }): Result {
		const { tree } = table;
		const t = table.seen(v, m.id);
		if (!tree.uses(v, t))
			throw new TableError(say("{thing} isn't yours to use.", { thing: t.name }));
		const f = fieldOf(t, 'Dice');
		const off = f?.showIf && table.answers.on(t, f) !== true;
		const text = f?.kind === 'text' && !off ? String(valueOf(f)) : '';
		if (!text.trim()) throw new TableError(say('{thing} has no dice.', { thing: t.name }));
		const by = tree.holders(t).find((h) => h.kind === 'character');
		return rolled(table, v, text, t, (r) => {
			if (!tree.sees(r, t)) return undefined;
			// Alice rolling for Alice needs saying once.
			const named = by && by.name !== table.nameOf(v.id) && tree.sees(r, by);
			return named ? `${by.name} · ${t.name}` : t.name;
		});
	},

	/** Dice typed by hand; `from` is the thing whose fields it may name. */
	roll(table: Table, v: Viewer, m: { text: string; from?: string }): Result {
		const from = m.from ? table.seen(v, m.from) : undefined;
		return rolled(table, v, dotCommand(cleanText(m.text), table.about.dice), from, () => '');
	},

	dice(table: Table, v: Viewer, m: { rules: DiceRules }): Result {
		table.gmOnly(v);
		if (!Object.hasOwn(DICE_RULES, m.rules)) throw new TableError(say('No such dice rules.'));
		table.editAbout().dice = m.rules;
		const line = say('rolls by {rules} from now on', { rules: say(DICE_RULES[m.rules]) });
		return { log: table.tell(v, () => line) };
	}
};
