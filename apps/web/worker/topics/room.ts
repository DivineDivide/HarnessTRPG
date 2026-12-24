import { cleanText, TableError } from '../limits';
import { say } from '../say';
import { writeSystem } from '../system';
import type { Result, Table } from '../table';
import type { Viewer } from '../tree';

export const room = {
	discord(table: Table, v: Viewer, m: { link: string }): Result {
		table.gmOnly(v);
		const link = cleanText(m.link).trim();
		if (link && !/^https:\/\/\S+$/.test(link))
			throw new TableError(say('A link starts with https://.'));
		table.editAbout().discord = link;
		return {};
	},

	/** Keeps the table as a system others can start from. */
	save(table: Table, v: Viewer, _: object): Result {
		table.gmOnly(v);
		return { save: writeSystem(table.tree, table.about.dice, table.about.templates) };
	}
};
