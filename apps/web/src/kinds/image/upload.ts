import { shrink } from 'engine/picture';
import { TableError } from '../../../worker/limits';
import { say } from '../../../worker/say';

/** Shrinks a picture and has the site keep it. Its address there, or a TableError with why not. */
export async function upload(file: Blob, person: string): Promise<string> {
	const small = await shrink(file).catch((e) => {
		throw new TableError(
			e instanceof RangeError
				? say('An SVG here holds at most 256 KB.')
				: say('That is not a picture.')
		);
	});
	const body = await (await fetch(small)).blob();
	const answer = await fetch(`/api/pictures?as=${encodeURIComponent(person)}`, {
		method: 'POST',
		body
	})
		.then((r) => r.json())
		.catch(() => ({ said: say('The picture was not sent. Try again.') }));
	if (!answer.address) throw new TableError(answer.said);
	return answer.address;
}
