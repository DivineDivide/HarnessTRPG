import { CAPS } from '../../worker/caps';
import { Told } from 'engine/said';
import { TableError } from '../../worker/limits';
import { say, type Words } from '../../worker/say';
import type { Site } from '../../worker/site';
import type { Left } from '../../worker/older';
import type { AnyFile } from '../../worker/system';
import { api } from '../accounts';
import { send } from '../kinds/image/upload';
import { told } from '../text';
import { read, type Bag } from './bag';

/** Letters a message has beside the file in it. */
const AROUND = 200;

/** A file on its way in: being read, then seen, until it is taken or put away. */
export class Taking {
	bag = $state.raw<Bag | null>(null);
	reading = $state(false);
	/** The thing it was picked for. */
	to = $state('');

	constructor(private readonly tell: (words: Words) => void) {}

	/** Shows what is in it, to take or to put away. */
	async take(files: readonly File[], to = ''): Promise<void> {
		const bag = await this.read(files);
		if (!bag) return;
		this.bag = bag;
		this.to = to;
	}

	async read(files: readonly File[]): Promise<Bag | undefined> {
		if (!files.length || this.reading) return;
		if (files.length > 1) return void this.tell(say('Bring one file at a time.'));
		this.reading = true;
		try {
			return await read(files[0]);
		} catch (e) {
			this.tell(this.wrong(e));
		} finally {
			this.reading = false;
		}
	}

	private wrong(e: unknown): Words {
		if (e instanceof TableError) return e.said;
		console.error(e);
		return say('Something went wrong.');
	}

	putAway(): void {
		this.bag = null;
	}
}

/** Refused before it is sent: a room shuts out a page that sends it more than this. */
export const fits = (file: AnyFile): boolean =>
	JSON.stringify(file).length + AROUND <= CAPS.message;

/**
 * Has the site keep a file's pictures, and says why some stay behind. `at` learns where each is
 * now, so that nothing is sent twice when a person goes on without the rest.
 */
export async function keep(pictures: Bag['pictures'], at: Map<string, string>): Promise<Left[]> {
	const waiting = [...pictures].filter(([word]) => !at.has(word));
	if (!waiting.length) return [];
	const { me } = await api<Site>('/api/me');
	if (!me) throw new Told(say('Sign in first.'));
	const lost = new Map<string, number>();
	for (const [word, picture] of waiting) {
		try {
			at.set(word, await send(typeof picture === 'string' ? await held(picture) : picture));
		} catch (e) {
			if (!(e instanceof TableError)) throw e;
			// One with an address keeps it, and shows as soon as anybody sends that picture here.
			at.set(word, picture instanceof Blob ? word : '');
			const why = told(e.said);
			lost.set(why, (lost.get(why) ?? 0) + 1);
		}
	}
	return [...lost].map(([why, n]) => ({
		on: 'picture',
		says: n === 1 ? say('1 picture. {why}', { why }) : say('{n} pictures. {why}', { n, why })
	}));
}

/** The picture that an old sheet's address holds. */
const held = (address: string): Promise<Blob> =>
	fetch(address)
		.then((r) => r.blob())
		.catch(() => Promise.reject(new TableError(say('That is not a picture.'))));

/** The file with its pictures where the site keeps them. */
export async function settled(bag: Bag, at: ReadonlyMap<string, string>): Promise<AnyFile> {
	if (!bag.pictures.size) return bag.file;
	const { withPictures } = await import('../../worker/older');
	return withPictures(bag.file, at);
}
