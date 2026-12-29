import { labelOf, valueOf } from '../fields';
import { shownTo } from '../formulas';
import { FIRST } from '../kinds/clock';
import { TableError } from '../limits';
import { joined, play } from '../play';
import { link, say, type Words } from '../say';
import { clockId } from '../sheet';
import type { Result, Table } from '../table';
import type { Viewer } from '../tree';
import { fieldOfKind, type On } from './kinds';

/**
 * Moves a clock by one, or back. `at` is the reading that was on the screen: of two people who
 * press at once, the second presses what is gone, and nothing happens.
 */
function turn(table: Table, v: Viewer, m: On & { at: number }, by: 1 | -1): Result {
	const [thing, f, at] = fieldOfKind(table, v, m, 'clock');
	if (at !== m.at) return {};
	if (by < 0 && at <= FIRST)
		throw new TableError(say('{clock} is at its first turn.', { clock: labelOf(f) }));
	const clock = clockId(thing, f);
	const done =
		by > 0
			? play(table, v, { tick: { clock, at } })
			: play(table, v, { back: { clock, at } }, { past: table.turnTo({ clock, to: at }) });
	const sees = shownTo(table, thing, f);
	const now = valueOf(table.tree.get(thing.id).fields.find((x) => x.id === f.id)!) as number;
	const label = labelOf(f);
	const name =
		thing.id === table.tree.rootId
			? label
			: say('{thing}: {text}', { thing: link(thing), text: label });
	const words: Words = done.failed
		? say('{clock} stays at {n}', { clock: name, n: at })
		: by > 0
			? say('{field} {was} → {now}', { field: name, was: at, now })
			: say('Back: {clock} {was} → {now}', { clock: name, was: at, now });
	const log = table.tell(v, (r) => {
		const did = done.line(r);
		// A turn that was stopped is news only to those who may know what stopped it.
		if (!sees(r) || (done.failed && !did)) return did;
		return did ? joined([words, did]) : words;
	});
	if (done.failed) return { log, reply: { t: 'error', message: done.line(v)! } };
	return { log, pressed: true, ...(by > 0 && { turn: { clock, to: now } }) };
}

export const clocks = {
	next: (table: Table, v: Viewer, m: On & { at: number }): Result => turn(table, v, m, 1),

	/** Takes back the turn that brought it here, with all that its rules did and nobody changed since. */
	back: (table: Table, v: Viewer, m: On & { at: number }): Result => turn(table, v, m, -1)
};
