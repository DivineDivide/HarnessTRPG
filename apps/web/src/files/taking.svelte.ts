import { CAPS } from '../../worker/caps';
import { Told } from 'engine/said';
import { TableError } from '../../worker/limits';
import { say, type Words } from '../../worker/say';
import type { Site } from '../../worker/site';
import type { AnyFile, SystemFile } from '../../worker/system';
import { api } from '../accounts';
import { upload } from '../kinds/image/upload';
import { t, told } from '../text';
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

	async take(files: readonly File[], to = ''): Promise<void> {
		if (!files.length || this.reading) return;
		if (files.length > 1) return this.tell(say('Bring one file at a time.'));
		this.reading = true;
		try {
			this.bag = await read(files[0]);
			this.to = to;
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
export async function keep(
	pictures: ReadonlyMap<string, string>,
	at: Map<string, string>
): Promise<string[]> {
	const waiting = [...pictures].filter(([word]) => !at.has(word));
	if (!waiting.length) return [];
	const { me } = await api<Site>('/api/me');
	if (!me) throw new Told(say('Sign in first.'));
	const lost = new Map<string, number>();
	for (const [word, address] of waiting) {
		try {
			const picture = await fetch(address)
				.then((r) => r.blob())
				.catch(() => Promise.reject(new TableError(say('That is not a picture.'))));
			at.set(word, await upload(picture));
		} catch (e) {
			if (!(e instanceof TableError)) throw e;
			at.set(word, '');
			const why = told(e.said);
			lost.set(why, (lost.get(why) ?? 0) + 1);
		}
	}
	return [...lost].map(([why, n]) =>
		n === 1 ? t('1 picture. {why}', { why }) : t('{n} pictures. {why}', { n, why })
	);
}

/** The file with its pictures where the site keeps them. */
export async function settled(bag: Bag, at: ReadonlyMap<string, string>): Promise<AnyFile> {
	if (!bag.pictures.size) return bag.file;
	const { withPictures } = await import('../../worker/older');
	return withPictures(bag.file as SystemFile, at);
}
