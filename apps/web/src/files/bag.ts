// A file someone brings, read in the page and seen before anything is sent. What reads old
// sheets and Excel cards is loaded only for such a file.
import type { Imported } from 'engine/excel';
import { TableError } from '../../worker/limits';
import { say, type Words } from '../../worker/say';
import type { AnyFile, SystemThing } from '../../worker/system';
import { t } from '../text';

export interface Bag {
	name: string;
	/** What a room takes. A word stands in it for each of its pictures. */
	file: AnyFile;
	pictures: ReadonlyMap<string, string>;
	/** What stays behind, or comes along changed: a phrase each. */
	left: Words[];
	/** Of the older sheet, whose buttons are Moves here. */
	old?: true;
	/** Of an Excel workbook: its formulas' answers beside Excel's, and the cells left over. */
	card?: Pick<Imported, 'left' | 'checks'>;
}

/** Bytes of a file worth reading in a page. */
const MOST = 100_000_000;

const refuse = (name: string, why: Words): never => {
	throw new TableError(say("{name} can't be opened: {why}.", { name, why }));
};

const begins = (bytes: Uint8Array, ...head: number[]) => head.every((b, i) => bytes[i] === b);

/** Reads any file that this site knows, or throws a TableError with what is wrong with it. */
export async function read(file: File): Promise<Bag> {
	const { name } = file;
	if (file.size > MOST) refuse(name, say('it is too big'));
	const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
	const zip = begins(head, 0x50, 0x4b, 3, 4);
	if (zip || /\.xlsx$/i.test(name)) {
		if (!zip) refuse(name, say('it is no Excel workbook'));
		return (await import('./convert')).fromExcel(file);
	}
	if (begins(head, 0xd0, 0xcf, 0x11, 0xe0) || /\.xls$/i.test(name))
		refuse(name, say('it is of an older Excel, so save it as .xlsx first'));
	if (file.type.startsWith('image/')) refuse(name, say('it is a picture, for a picture field'));
	let data: unknown;
	try {
		data = JSON.parse(await file.text());
	} catch {
		refuse(name, say("it isn't JSON, nor an Excel workbook"));
	}
	const { fromJson } = await import('./convert');
	return fromJson(data, name.replace(/\.json$/i, ''));
}

/** Of the site's own format, which a new room opens as it is. */
export const isOwn = (text: string): boolean => {
	try {
		return typeof JSON.parse(text)?.format === 'number';
	} catch {
		return false;
	}
};

const COUNTED = [
	'character',
	'scene',
	'table',
	'move',
	'note',
	'item',
	'backpack',
	'clock'
] as const;
type Counted = (typeof COUNTED)[number] | 'template' | 'picture';

const words = (n: number, old: boolean): Record<Counted, string> => ({
	character: n === 1 ? t('1 character') : t('{n} characters', { n }),
	scene: n === 1 ? t('1 scene') : t('{n} scenes', { n }),
	table: n === 1 ? t('1 table') : t('{n} tables', { n }),
	move: old
		? n === 1
			? t('1 Move from a button')
			: t('{n} Moves from buttons', { n })
		: n === 1
			? t('1 Move')
			: t('{n} Moves', { n }),
	note: n === 1 ? t('1 note') : t('{n} notes', { n }),
	item: n === 1 ? t('1 item') : t('{n} items', { n }),
	backpack: n === 1 ? t('1 backpack') : t('{n} backpacks', { n }),
	clock: n === 1 ? t('1 clock') : t('{n} clocks', { n }),
	template: n === 1 ? t('1 template') : t('{n} templates', { n }),
	picture: n === 1 ? t('1 picture') : t('{n} pictures', { n })
});

export const roomOf = (file: AnyFile): SystemThing | undefined =>
	'room' in file ? file.room : undefined;

/** The things a file adds to a room, each with all it holds. */
export const thingsIn = (file: AnyFile): SystemThing[] =>
	'thing' in file ? [file.thing] : (file.room.holds ?? []);

/** What a file becomes, a phrase for each kind of thing in it. */
export function becomes({ file, pictures, old }: Bag): string[] {
	const n = new Map<Counted, number>();
	const count = (what: Counted, more = 1) => more && n.set(what, (n.get(what) ?? 0) + more);
	const walk = (x: SystemThing) => {
		if (x.kind !== 'room') count(x.kind);
		if (Array.isArray(x.fields))
			for (const { kind } of x.fields) if (kind === 'table' || kind === 'clock') count(kind);
		x.holds?.forEach(walk);
	};
	const room = roomOf(file);
	if (room) walk(room);
	else thingsIn(file).forEach(walk);
	count('clock', ('clocks' in file && file.clocks?.length) || 0);
	count('template', ('templates' in file && file.templates?.length) || 0);
	count('picture', pictures.size);
	return [...COUNTED, 'template' as const, 'picture' as const].flatMap((what) =>
		n.has(what) ? [words(n.get(what)!, !!old)[what]] : []
	);
}
