import { dotCommand } from '../dice';
import { cleanText, TableError } from '../limits';
import { link, say } from '../say';
import type { Result, Table } from '../table';
import { isDice, speaks } from '../talk';
import type { Viewer } from '../tree';
import { rolled } from './dice';

/** The most letters one line of talk holds. */
const MOST = 2000;

/** The one person it is for, who has to be someone else at this table. */
function heardBy(table: Table, v: Viewer, to: string | undefined): string | undefined {
	if (to === undefined) return undefined;
	if (to === v.id || !table.about.people.some((p) => p.id === to))
		throw new TableError(say('That names someone who is not here.'));
	return to;
}

function voice(table: Table, v: Viewer, id: string) {
	const { tree } = table;
	const t = table.seen(v, id);
	const { kind, name } = t;
	if (!speaks(v, { kind, owner: tree.ownerOf(t) }, (p) => table.viewer(p).gm))
		throw new TableError(say("{thing} isn't yours to speak as.", { thing: name }));
	return t;
}

export const talk = {
	/**
	 * Words said to everybody or whispered to one, or dice: `from` is the thing whose fields they
	 * may name. Dice kept for one person are a secret roll, which a GM reads too.
	 */
	say(
		table: Table,
		v: Viewer,
		m: { text: string; as?: string; to?: string; from?: string }
	): Result {
		const text = cleanText(m.text, MOST).trim();
		if (!text) return {};
		const to = heardBy(table, v, m.to);
		if (isDice(text)) {
			const from = m.from ? table.seen(v, m.from) : undefined;
			return {
				log: table.tell(v, rolled(table, v, dotCommand(text, table.about.dice), from, { to }))
			};
		}
		const as = m.as === undefined ? undefined : voice(table, v, m.as);
		const log = table.tell(v, (r) => {
			if (to !== undefined && r.id !== v.id && r.id !== to) return undefined;
			return {
				text,
				kind: 'chat',
				...(to !== undefined && { to: table.nameOf(to) }),
				// Whoever can't see the speaker hears a voice, and is not told whose it is.
				...(as && (table.tree.sees(r, as) ? { as: link(as) } : { who: say('Someone') }))
			};
		});
		return { log };
	}
};
