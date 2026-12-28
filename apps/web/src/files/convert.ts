// What reads an older sheet's file or an Excel card, and loads with them only.
import { fromBook } from 'engine/excel';
import { ImportError, validate } from 'engine/io';
import { shrink } from 'engine/picture';
import { readBook } from 'engine/xlsx';
import { TableError } from '../../worker/limits';
import { droppedBy, fromDoc } from '../../worker/older';
import { say, type Said } from '../../worker/say';
import {
	readBrought,
	readSystem,
	writeAll,
	writeSystem,
	type AnyFile,
	type ThingFile
} from '../../worker/system';
import { Tree } from '../../worker/tree';
import type { Bag } from './bag';
import { looseIn } from './loose';

/** The same file, checked as the room checks it, with each field in full. */
function checked(file: AnyFile): AnyFile {
	if (!('thing' in file)) {
		const { tree, dice, templates } = readSystem(file);
		return writeSystem(tree, dice, templates);
	}
	const [things] = readBrought(file).things;
	const { dice, clocks } = file as ThingFile;
	const thing = writeAll(new Tree(things[0].id, things), things[0]);
	return { format: 2, ...(dice && { dice }), thing, ...(clocks && { clocks }) };
}

export function fromJson(data: unknown, name: string): Bag {
	if (typeof (data as { format?: unknown } | null)?.format === 'number') {
		const file = checked(data as AnyFile);
		return { name, file, pictures: new Map(), left: [], loose: looseIn(file) };
	}
	try {
		const { file, pictures, left } = fromDoc(validate(data), name);
		readSystem(file);
		return { name, file, pictures, left: [...left, ...droppedBy(data)], old: true };
	} catch (e) {
		if (!(e instanceof ImportError)) throw e;
		throw new TableError(say("{name} can't be opened: {why}.", { name, why: e.said }));
	}
}

/** A workbook as a character. It never leaves this page. */
export async function fromExcel(file: File): Promise<Bag> {
	const name = file.name.replace(/\.xlsx$/i, '');
	const refuse = (why: Said): never => {
		throw new TableError(say("{name} can't be opened: {why}.", { name: file.name, why }));
	};
	// The reader throws whatever a broken file makes it trip over, which tells a person nothing.
	const { book, pictures } = await readBook(file).catch(() =>
		refuse(say('it is no Excel workbook'))
	);
	if (!book.sheets.length) refuse(say('it has no sheet to show'));
	let unread = 0;
	const drawn = await Promise.all(pictures.map((p) => shrink(p).catch(() => (unread++, ''))));
	const { character, left, checks } = fromBook(book, drawn);
	if (!character.fields.length) refuse(say('nothing in it became a field'));
	const older = fromDoc({ version: 3, clocks: [], templates: [], characters: [character] }, name);
	readSystem(older.file);
	if (unread)
		older.left.push({
			on: 'picture',
			says: say('{n} pictures of a kind that a page can’t show.', { n: unread })
		});
	return { name, ...older, card: { left, checks } };
}
