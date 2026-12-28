// A file someone brings, read in the page and seen before anything is sent. What reads old
// files, and what unpacks one, is loaded only when there is one.
import type { Imported } from 'engine/excel';
import { TableError } from '../../worker/limits';
import type { Left, Part } from '../../worker/older';
import { say, type Words } from '../../worker/say';
import { keptIn } from '../../worker/site';
import type { AnyFile, SystemThing } from '../../worker/system';
import { t } from '../text';
import type { Loose } from './loose';
import { ENDING } from './save';
import type { Unpacked } from './zip';

export interface Bag {
	name: string;
	/** What a room takes. A word stands in it for each of its pictures, or the address it had. */
	file: AnyFile;
	/** What came with it, as an address that holds it or as it is. */
	pictures: ReadonlyMap<string, string | Blob>;
	/** What stays behind, or comes along changed. */
	left: Left[];
	/** What names something outside of the file, which the room it goes to may have. */
	loose?: Loose[];
	/** Of the older sheet, whose buttons are Moves here. */
	old?: true;
	/** Of an Excel workbook: its formulas' answers beside Excel's, and the cells left over. */
	card?: Pick<Imported, 'left' | 'checks'>;
}

/** Bytes of a file worth reading in a page, and of what is packed in it. */
const MOST = 100_000_000;

const refuse = (name: string, why: Words): never => {
	throw new TableError(say("{name} can't be opened: {why}.", { name, why }));
};

const begins = (bytes: Uint8Array, ...head: number[]) => head.every((b, i) => bytes[i] === b);

/** Undefined is a zip that holds no room, or a broken one. */
async function unpacked(file: File): Promise<Unpacked | undefined> {
	const { unpack } = await import('./zip');
	try {
		return unpack(new Uint8Array(await file.arrayBuffer()), MOST);
	} catch (e) {
		return e instanceof RangeError ? refuse(file.name, say('it is too big')) : undefined;
	}
}

/** Reads any file that this site knows, or throws a TableError with what is wrong with it. */
export async function read(file: File): Promise<Bag> {
	const { name } = file;
	if (file.size > MOST) refuse(name, say('it is too big'));
	const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
	const zip = begins(head, 0x50, 0x4b, 3, 4);
	const ours = name.toLowerCase().endsWith(ENDING);
	const excel = /\.xlsx$/i.test(name);
	if (zip && !excel) {
		const found = await unpacked(file);
		if (found) return fromText(found, name);
		if (ours) refuse(name, say('it is damaged'));
	}
	if (zip || excel) {
		if (!zip) refuse(name, say('it is no Excel workbook'));
		return (await import('./convert')).fromExcel(file);
	}
	if (begins(head, 0xd0, 0xcf, 0x11, 0xe0) || /\.xls$/i.test(name))
		refuse(name, say('it is of an older Excel, so save it as .xlsx first'));
	if (file.type.startsWith('image/')) refuse(name, say('it is a picture, for a picture field'));
	return fromText({ text: await file.text(), pictures: new Map(), strange: 0 }, name);
}

async function fromText({ text, pictures, strange }: Unpacked, name: string): Promise<Bag> {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		refuse(name, say("it isn't JSON, nor an Excel workbook"));
	}
	const { fromJson } = await import('./convert');
	const bag = fromJson(data, name.replace(/\.(json|trpg|zip)$/i, ''));
	const left = [...bag.left];
	const elsewhere = keptIn(text).filter((address) => !pictures.has(address));
	// Asked of the site: this browser may still hold one that is gone from there.
	const here = elsewhere.map((address) => fetch(address, { cache: 'reload' }).then((r) => r.ok));
	const n = (await Promise.all(here.map((x) => x.catch(() => false)))).filter((ok) => !ok).length;
	if (n)
		left.push({
			on: 'picture',
			says:
				n === 1
					? say('1 picture, which is missing from the file.')
					: say('{n} pictures, which are missing from the file.', { n })
		});
	if (strange)
		left.push({
			on: 'rest',
			says:
				strange === 1
					? say('1 file of a kind that this site can’t keep.')
					: say('{n} files of a kind that this site can’t keep.', { n: strange })
		});
	return { ...bag, pictures: new Map([...bag.pictures, ...pictures]), left };
}

/** Of the site's own format and whole, so that there is nothing to see before it opens. */
export const opensAtOnce = ({ old, card, pictures, left, loose }: Bag): boolean =>
	!old && !card && !pictures.size && !left.length && !loose?.length;

const PARTS = [
	'character',
	'scene',
	'table',
	'move',
	'note',
	'item',
	'backpack',
	'clock',
	'template',
	'picture',
	'rest'
] as const satisfies Part[];

const words = (n: number, old: boolean): Record<Part, string> => ({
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
	picture: n === 1 ? t('1 picture') : t('{n} pictures', { n }),
	rest: t('Also in the file')
});

export const roomOf = (file: AnyFile): SystemThing | undefined =>
	'room' in file ? file.room : undefined;

/** The things a file adds to a room, each with all it holds. */
export const thingsIn = (file: AnyFile): SystemThing[] =>
	'thing' in file ? [file.thing] : (file.room.holds ?? []);

/** All of one kind in a file: how many, their names, and what of them stays behind. */
export interface Line {
	part: Part;
	text: string;
	names: string[];
	left: Words[];
}

/** What a file becomes, a line for each kind of thing in it. */
export function becomes({ file, pictures, old, left }: Bag, more: readonly Left[] = []): Line[] {
	const found = new Map<Part, string[]>();
	const add = (part: Part, ...names: string[]) =>
		found
			.set(part, found.get(part) ?? [])
			.get(part)!
			.push(...names);
	const walk = (x: SystemThing) => {
		if (x.kind !== 'room') add(x.kind, x.name);
		if (Array.isArray(x.fields))
			for (const { kind, label } of x.fields)
				if (kind === 'table' || kind === 'clock') add(kind, label);
		x.holds?.forEach(walk);
	};
	const room = roomOf(file);
	if (room) walk(room);
	else thingsIn(file).forEach(walk);
	for (const { label } of ('clocks' in file && file.clocks) || []) add('clock', label);
	for (const { name } of ('templates' in file && file.templates) || []) add('template', name);
	for (const _ of pictures) add('picture', '');
	const all = [...left, ...more];
	for (const { on } of all) add(on);
	return PARTS.filter((part) => found.has(part)).map((part) => ({
		part,
		text: words(found.get(part)!.length, !!old)[part],
		names: [...new Set(found.get(part))].filter(Boolean),
		left: all.filter(({ on }) => on === part).map(({ says }) => says)
	}));
}
