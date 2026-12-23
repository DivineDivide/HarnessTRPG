import { TableError } from '../limits';
import { say } from '../say';
import type { NewEntry, Result, Table } from '../table';
import type { Viewer } from '../tree';

/** Someone in the room's list, to change. */
function person(table: Table, id: string) {
	const p = table.editAbout().people.find((x) => x.id === id);
	if (!p) throw new TableError(say('That names someone who is not here.'));
	return p;
}

export const people = {
	/** Makes someone a GM beside the owner, or a player again. */
	gm(table: Table, v: Viewer, m: { id: string; gm: boolean }): Result {
		table.ownerOnly(v);
		if (m.id === v.id) throw new TableError(say('The owner is always a GM.'));
		const p = person(table, m.id);
		if (!!p.gm === !!m.gm) return {};
		if (m.gm) p.gm = true;
		else delete p.gm;
		const who = { who: p.name };
		const line = m.gm ? say('makes {who} a GM', who) : say('makes {who} a player again', who);
		return { log: table.tell(v, () => line) };
	}
};

/** Gives the room to someone in it. Whoever had it stays a GM. */
export function handOver(table: Table, by: Viewer, to: string): NewEntry | undefined {
	const p = person(table, to);
	p.gm = true;
	table.editAbout().owner = to;
	return table.tell(by, () => say('hands the room to {who}', { who: p.name }));
}
