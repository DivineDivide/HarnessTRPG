import { say, type Words } from '../../worker/say';

/** What a room's file is called. It is a zip, but Safari unpacks whatever is called one. */
export const ENDING = '.trpg';

/** Saves a file on this person's computer with the pictures it names, and says which are gone. */
export async function save(name: string, text: string): Promise<Words | undefined> {
	const { pack } = await import('./zip');
	const { file, gone } = await pack(text);
	const a = document.createElement('a');
	a.href = URL.createObjectURL(file);
	a.download = name + ENDING;
	a.click();
	URL.revokeObjectURL(a.href);
	if (!gone) return undefined;
	return gone === 1
		? say('Saved without 1 picture, which this site no longer has.')
		: say('Saved without {n} pictures, which this site no longer has.', { n: gone });
}
