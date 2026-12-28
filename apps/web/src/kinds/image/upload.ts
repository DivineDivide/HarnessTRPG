import { shrink } from 'engine/picture';
import { TableError } from '../../../worker/limits';
import { say } from '../../../worker/say';
import { asked } from '../../accounts';

/** Shrinks a picture and has the site keep it. Its address there, or a TableError with why not. */
export async function upload(file: Blob): Promise<string> {
	const small = await shrink(file).catch((e) => {
		throw new TableError(
			e instanceof RangeError
				? say('An SVG here holds at most 256 KB.')
				: say('That is not a picture.')
		);
	});
	return send(await (await fetch(small)).blob());
}

/** Has the site keep a picture as it is, so that the same one has the same address everywhere. */
export async function send(body: Blob): Promise<string> {
	const answer = await fetch(asked('/api/pictures'), { method: 'POST', body })
		.then((r) => r.json())
		.catch(() => ({ said: say('The picture was not sent. Try again.') }));
	if (!answer.address) throw new TableError(answer.said);
	return answer.address;
}
