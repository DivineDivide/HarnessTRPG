import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, expect, it, vi } from 'vitest';
import { pack, unpack } from './zip';

const MOST = 1_000_000;
const at = (x: string, ending = 'webp') => `/api/pictures/${x.repeat(64)}.${ending}`;
const [face, map, icon, letter, gone] = [
	at('1'),
	at('2', 'svg'),
	at('3', 'png'),
	at('4', 'jpg'),
	at('5')
];
/** As a room writes them: in a field, a table's cell, a template, and the text of a note. */
const text = JSON.stringify({
	room: { fields: [{ value: face }, { value: [{ cells: { look: map } }] }] },
	templates: [{ fields: [{ value: icon }, { value: face }] }],
	note: `![](${letter}) and https://elsewhere.example${at('6')}`
});

const asked: string[] = [];
function site(without = '') {
	vi.stubGlobal('fetch', async (address: string) => {
		asked.push(address);
		if (address === without) return new Response('', { status: 404 });
		return new Response(`the bytes of ${address}`);
	});
}
afterEach(() => {
	vi.unstubAllGlobals();
	asked.length = 0;
});
const bytes = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

it('packs each picture once, from wherever the room names it', async () => {
	site();
	const { file, gone } = await pack(text);
	expect(gone).toBe(0);
	expect(asked.sort()).toEqual([face, map, icon, letter].sort());
	const inside = unzipSync(await bytes(file));
	expect(Object.keys(inside).sort()).toEqual(
		['data.json', ...[face, map, icon, letter].map((a) => a.slice('/api/'.length))].sort()
	);
	expect(strFromU8(inside['data.json'])).toBe(text);
});

it('is saved without a picture that is gone, and counts it', async () => {
	site(gone);
	const { file, gone: n } = await pack(JSON.stringify([face, gone]));
	expect(n).toBe(1);
	expect([...unpack(await bytes(file), MOST)!.pictures.keys()]).toEqual([face]);
});

it('gives back the same room and the same bytes', async () => {
	site();
	const back = unpack(await bytes((await pack(text)).file), MOST)!;
	expect([back.text, back.strange]).toEqual([text, 0]);
	expect(await back.pictures.get(map)!.text()).toBe(`the bytes of ${map}`);
});

it('opens as it was after someone unpacked it, looked, and packed the folder', () => {
	const again = zipSync({
		'My room/': new Uint8Array(),
		'My room/data.json': strToU8(JSON.stringify([face])),
		[`My room${face.slice('/api'.length)}`]: strToU8('face'),
		'My room/.DS_Store': strToU8('x'),
		'__MACOSX/My room/._data.json': strToU8('x')
	});
	const back = unpack(again, MOST)!;
	expect([[...back.pictures.keys()], back.strange]).toEqual([[face], 0]);
});

it('takes only what the room names, and counts what no site like this one keeps', () => {
	const more = zipSync({
		'data.json': strToU8('{}'),
		[face.slice('/api/'.length)]: strToU8('unnamed'),
		'sounds/rain.mp3': strToU8('drip'),
		'sounds/door.mp3': strToU8('creak')
	});
	expect(unpack(more, MOST)).toMatchObject({ pictures: new Map(), strange: 2 });
	expect(unpack(zipSync({ 'xl/workbook.xml': strToU8('x') }), MOST)).toBeUndefined();
});

it('refuses what would unpack to far more than it is', () => {
	const zeros = new Uint8Array(3 * MOST);
	const room = zipSync({ 'data.json': zeros });
	expect(room.length).toBeLessThan(MOST / 100);
	expect(() => unpack(room, MOST)).toThrow(RangeError);
	const picture = zipSync({
		'data.json': strToU8(JSON.stringify([face])),
		[face.slice('/api/'.length)]: zeros
	});
	expect(() => unpack(picture, MOST)).toThrow(RangeError);
});

it('counts a file as often as a zip lists it', () => {
	const once = zipSync({ 'data.json': new Uint8Array(MOST / 2) });
	const end = once.length - 22;
	const list = new DataView(once.buffer).getUint32(end + 16, true);
	const thrice = new Uint8Array([
		...once.subarray(0, end),
		...once.subarray(list, end),
		...once.subarray(list)
	]);
	for (const at of [8, 10]) new DataView(thrice.buffer).setUint16(thrice.length - 22 + at, 3, true);
	expect(() => unpack(thrice, MOST)).toThrow(RangeError);
});
