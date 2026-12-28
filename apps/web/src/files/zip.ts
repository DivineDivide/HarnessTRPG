// A room's file as it is saved: a zip of the room itself, as `data.json`, and of each file that
// it names, in the folder that the site keeps it in. Loaded when one is saved or opened.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { keptIn } from '../../worker/site';

const ROOM = 'data.json';
const API = '/api/';

/** `gone` is how many files the text names that the site no longer has. */
export async function pack(text: string): Promise<{ file: Blob; gone: number }> {
	const files: Zippable = { [ROOM]: strToU8(text) };
	const fetched = keptIn(text).map(async (address) => {
		const answer = await fetch(address);
		if (!answer.ok) return false;
		// Any other picture is packed already: trying again takes long and saves nothing.
		const level = address.endsWith('.svg') ? 6 : 0;
		files[address.slice(API.length)] = [new Uint8Array(await answer.arrayBuffer()), { level }];
		return true;
	});
	const came = await Promise.all(fetched.map((f) => f.catch(() => false)));
	return { file: new Blob([zipSync(files)]), gone: came.filter((ok) => !ok).length };
}

export interface Unpacked {
	text: string;
	/** By the address that the text names each by. */
	pictures: Map<string, Blob>;
	/** Files of a kind that this site keeps none of. */
	strange: number;
}

/**
 * Undefined is a zip of something else. Throws a RangeError for more than `most` bytes, before it
 * unpacks them: a zip can hold a thousand times its size.
 */
export function unpack(zip: Uint8Array, most: number): Unpacked | undefined {
	const names = new Set<string>();
	unzipSync(zip, { filter: ({ name }) => !names.add(name) });
	// Someone who unpacked it to look, and packed it again, has it all in one more folder.
	const room = [...names].find((name) => /^(?!__MACOSX\/)([^/]+\/)?data\.json$/.test(name));
	if (!room) return undefined;
	const folder = room.slice(0, -ROOM.length);
	const files = [...names]
		.filter((name) => name.startsWith(folder))
		.map((name) => name.slice(folder.length))
		// What a computer adds by itself, and the folders themselves.
		.filter((name) => !/^__MACOSX\/|(^|\/)(\.|$)/.test(name));

	let bytes = 0;
	const take = (some: string[]) => {
		const wanted = new Set(some.map((name) => folder + name));
		return unzipSync(zip, {
			filter: ({ name, originalSize }) => {
				if (!wanted.has(name)) return false;
				bytes += originalSize;
				if (bytes > most) throw new RangeError('unpacks to too much');
				return true;
			}
		});
	};
	const text = strFromU8(take([ROOM])[room]);
	const named = keptIn(text).filter((address) => names.has(folder + address.slice(API.length)));
	const taken = take(named.map((address) => address.slice(API.length)));
	return {
		text,
		pictures: new Map(
			named.map((a) => [a, new Blob([taken[folder + a.slice(API.length)] as BlobPart])])
		),
		strange: files.filter((name) => name !== ROOM && !name.startsWith('pictures/')).length
	};
}
