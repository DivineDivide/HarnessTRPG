import ExcelJS from 'exceljs';
import { zipSync, strToU8 } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Left } from '../../worker/older';
import type { View, ViewThing } from '../../worker/protocol';
import { Table } from '../../worker/table';
import showcase from '../../worker/testing/showcase.json';
import { told } from '../text';
import { firstPlace, leftHere, placesFor } from './adding';
import { becomes, opensAtOnce, read, type Bag } from './bag';
import { pack } from './zip';

const file = (name: string, body: BlobPart, type = '') => new File([body], name, { type });
const json = (name: string, data: unknown) => file(name, JSON.stringify(data));
const book = async (fill: (sheet: ExcelJS.Worksheet) => void, name = 'Ada.xlsx') => {
	const wb = new ExcelJS.Workbook();
	fill(wb.addWorksheet('Card'));
	return file(name, (await wb.xlsx.writeBuffer()) as ArrayBuffer);
};

const SYSTEMS = import.meta.glob('../../../../systems/*.json', { eager: true, import: 'default' });
const lines = (bag: Bag) => becomes(bag).map(({ text }) => text);

describe('a file someone brings', () => {
	it('is seen as what it becomes', async () => {
		const old = await read(json('Old.json', showcase));
		expect(lines(old)).toEqual([
			'2 characters',
			'4 tables',
			'2 Moves from buttons',
			'1 clock',
			'1 template'
		]);
		const lamp = await read(
			json('Lamp.json', { format: 2, thing: { kind: 'item', name: 'Lamp' } })
		);
		expect([lamp.name, lines(lamp)]).toEqual(['Lamp', ['1 item']]);
		expect(becomes(lamp)[0]).toEqual({ part: 'item', text: '1 item', names: ['Lamp'], left: [] });
	});

	it('keeps a field called formula or from as it was typed', async () => {
		const thing = { kind: 'item', name: 'Potion', fields: { formula: 'H2O', from: 'Rome!' } };
		const bag = await read(json('Potion.json', { format: 2, thing }));
		const table = Table.create(
			{ format: 1, dice: 'DiceBot', room: { kind: 'room', name: 'R' } },
			{ id: 'gina', name: 'Gina' }
		);
		table.handle('gina', { t: 'addFile', to: table.about.root, file: bag.file });
		expect(table.tree.all()[1].fields.map((f) => f.value)).toEqual(['H2O', 'Rome!']);
	});

	it('may be a workbook, with the cells and formulas to look at', async () => {
		const bag = await read(
			await book((sheet) => {
				for (const [at, value] of [
					['A1', 'Might'],
					['B1', 3],
					['A2', 'Twice'],
					['B2', { formula: 'B1*2', result: 6 }],
					['D9', 41]
				] as [string, ExcelJS.CellValue][])
					sheet.getCell(at).value = value;
				for (const at of ['A1', 'A2']) sheet.getCell(at).font = { bold: true };
			})
		);
		expect(bag.card!.checks).toMatchObject([{ at: 'B2', ours: '6', excel: '6', ok: true }]);
		expect(bag.card!.left).toMatchObject([{ at: 'D9', text: '41' }]);
		expect(lines(bag)).toEqual(['1 character']);
	});

	it('is refused with what is wrong with it', async () => {
		const zip = new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9]);
		const wrong: [File | Promise<File>, string][] = [
			[file('a.xlsx', 'words'), 'it is no Excel workbook'],
			[file('a.xlsx', zip), 'it is no Excel workbook'],
			[file('a.docx', zip), 'it is no Excel workbook'],
			[file('a.trpg', zip), 'it is damaged'],
			[file('a.trpg', zipSync({ 'notes.txt': strToU8('Hi') })), 'it is damaged'],
			[book(() => {}, 'a.xlsx'), 'found nothing to make fields from'],
			[file('a.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), 'save it as .xlsx first'],
			[file('a.png', 'x', 'image/png'), 'it is a picture'],
			[file('a.txt', 'words'), "it isn't JSON"],
			[json('a.json', null), 'not a sheet document'],
			[json('a.json', { version: 4 }), 'made by a newer version'],
			[json('a.json', { ...showcase, characters: [{}] }), 'a character is malformed'],
			[json('a.json', { format: 2, thing: { kind: 'item' } }), 'A thing needs a name.']
		];
		for (const [given, why] of wrong) await expect(read(await given)).rejects.toThrow(why);
	});
});

describe('a file of this site', () => {
	afterEach(() => vi.unstubAllGlobals());
	const [here, gone] = ['a', 'b'].map((x) => `/api/pictures/${x.repeat(64)}.webp`);
	/** A site that keeps the first of them only. */
	const site = () =>
		vi.stubGlobal('fetch', async (address: string) =>
			address === here ? new Response('pixels') : new Response('', { status: 404 })
		);
	const room = (...pictures: string[]) => ({
		format: 2,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'Cellar',
			holds: pictures.map((value) => ({
				kind: 'item',
				name: 'Lamp',
				fields: [{ label: 'Picture', kind: 'image', value }]
			}))
		}
	});
	const told_ = (bag: Bag) =>
		becomes(bag).map(({ text, left }) => [text, ...left.map(told)].join(' | '));

	it('brings its pictures, which are seen before it opens', async () => {
		site();
		const { file: saved } = await pack(JSON.stringify(room(here, here)));
		const bag = await read(file('Cellar.trpg', saved));
		expect([bag.name, told_(bag)]).toEqual(['Cellar', ['2 items', '1 picture']]);
		expect([...bag.pictures.keys()]).toEqual([here]);
		expect(opensAtOnce(bag)).toBe(false);
	});

	it('opens at once when all of it is here', async () => {
		site();
		expect(opensAtOnce(await read(json('Cellar.json', room(here))))).toBe(true);
		const { file: saved } = await pack(JSON.stringify(room()));
		expect(opensAtOnce(await read(file('Cellar.trpg', saved)))).toBe(true);
	});

	it('says on their own lines what it lacks and what has no place here', async () => {
		site();
		const missing = '0 pictures | 1 picture, which is missing from the file.';
		expect(told_(await read(json('Cellar.json', room(gone))))).toEqual(['1 item', missing]);
		const newer = zipSync({
			'data.json': strToU8(JSON.stringify(room())),
			'sounds/rain.mp3': strToU8('drip')
		});
		expect(told_(await read(file('Cellar.trpg', newer)))).toEqual([
			'Also in the file | 1 file of a kind that this site can’t keep.'
		]);
	});
});

describe('what a file names outside of itself', () => {
	const field = (id: string, more: object) => ({ id, label: id.toUpperCase(), ...more });
	const formula = (id: string, text: string) => field(id, { kind: 'formula', formula: text });
	const number = (id: string) => field(id, { kind: 'number', value: 1 });
	const marks = (bag: Bag, more: Left[] = (bag.loose ?? []).map((x) => x.left)) =>
		more.map(({ on, says }) => `${on}: ${told(says)}`);

	it('is nothing for a whole room, whatever names whatever in it', async () => {
		const rule = { id: 'r', when: { tick: 'room1!turn' }, then: ['@{rook1!hp} -= @hp'] };
		const holds = [
			{
				...{ id: 'rook1', kind: 'character', name: 'Rook' },
				fields: [number('hp'), formula('sum', '@hp + @{lamp1!oil} + @{lamp1!_across}')]
			},
			{ id: 'lamp1', kind: 'item', name: 'Lamp', fields: [number('oil'), number('hp')] }
		];
		(holds[1].fields[1] as { rules?: object[] }).rules = [rule];
		const fields = [field('turn', { kind: 'clock', value: 1 })];
		const room = { id: 'room1', kind: 'room', name: 'Cellar', fields, holds };
		const bag = await read(json('Cellar.json', { format: 2, dice: 'DiceBot', room }));
		expect(marks(bag)).toEqual([]);
		for (const system of Object.values(SYSTEMS))
			expect(marks(await read(json('Ours.json', system)))).toEqual([]);
	});

	it('is told on the line of the thing, unless the room it goes to has it', async () => {
		const as = views();
		const rook = as('gina').things.find((x) => x.name === 'Rook')!;
		const room = as('gina').room;
		const turn = as('gina').things.find((x) => x.id === room)!.fields[0].id;
		const adds = (id: string, line: string) =>
			field(id, { kind: 'text', rules: [{ id: 'r', when: { press: 'blade1!' }, then: [line] }] });
		const thing = {
			...{ id: 'blade1', kind: 'item', name: 'Blade' },
			fields: [
				formula('own', '@edge + @{blade1!edge}'),
				number('edge'),
				formula('far', '@{nobody1!hp} + 1'),
				formula('hidden', '#REF! + 1'),
				formula('near', `@{${room}!${turn}} + @{${rook.id}!_across}`),
				field('hits', {
					kind: 'table',
					columns: [{ id: 'by', name: 'By', kind: 'formula', formula: '@{nobody1!hp}' }],
					value: []
				}),
				// A row added to that table: its column is here, and what goes in it is not.
				adds('strike', '@hits += {@by: @edge}'),
				adds('parry', '@hits += {@by: @gone}')
			]
		};
		const bag = await read(json('Blade.json', { format: 2, thing }));
		const says = (on: string, of: string) =>
			`${on}: ${of} on Blade names something that isn’t here.`;
		const lost = [
			says('item', 'FAR'),
			says('item', 'HIDDEN'),
			says('table', 'HITS'),
			says('item', 'PARRY')
		];
		expect(marks(bag, leftHere(bag, as('gina')))).toEqual(lost);
		expect(marks(bag)).toEqual([...lost.slice(0, 2), says('item', 'NEAR'), ...lost.slice(2)]);
		expect(opensAtOnce(bag)).toBe(false);
	});
});

/** Gina's room, where Bob owns Rook. */
function views() {
	const holds = [
		{ kind: 'scene', name: 'Hall', holds: [{ kind: 'character', name: 'Rook' }] },
		{ kind: 'item', name: 'Lamp' }
	];
	const fields = [{ label: 'Turn', kind: 'clock' }];
	const room = { kind: 'room', name: 'Cellar', fields, holds };
	const table = Table.create({ format: 2, dice: 'DiceBot', room }, { id: 'gina', name: 'Gina' });
	for (const p of ['Bob', 'Dave']) table.join(p.toLowerCase(), p);
	const rook = table.tree.all().find((t) => t.name === 'Rook')!;
	table.handle('gina', { t: 'owner', id: rook.id, owner: 'bob' });
	return (as: string) => table.view(as);
}

describe('where a file goes', () => {
	const offered = (view: View, asked = '') =>
		placesFor(view, asked).map((p) => '-'.repeat(p.depth ?? 0) + p.label);
	const id = (view: View, name: string) => view.things.find((x: ViewThing) => x.name === name)!.id;

	it('is wherever this person may add by hand', () => {
		const as = views();
		expect(offered(as('gina'))).toEqual(['Cellar', '-Hall', '--Rook']);
		expect(offered(as('gina'), id(as('gina'), 'Lamp'))).toEqual([
			'Cellar',
			'-Hall',
			'--Rook',
			'-Lamp'
		]);
		expect(offered(as('bob'))).toEqual(['Rook']);
		expect(offered(as('dave'))).toEqual([]);
	});

	it('is the room for its GM, one’s own character for a player, or where it was asked for', () => {
		const as = views();
		const first = (who: string, asked = '') =>
			firstPlace(as(who), placesFor(as(who), asked), asked);
		expect(first('gina')).toBe(as('gina').room);
		expect(first('gina', id(as('gina'), 'Hall'))).toBe(id(as('gina'), 'Hall'));
		expect(first('bob')).toBe(id(as('bob'), 'Rook'));
		expect(first('dave')).toBe('');
	});

	it('says what stays behind there', async () => {
		const as = views();
		const bag = await read(json('Old.json', showcase));
		const left = (b: Bag, who: string) =>
			leftHere(b, as(who)).map(({ on, says }) => `${on}: ${told(says)}`);
		const turn = 'clock: Turn: this room has one of its own, which rules go by here.';
		expect(left(bag, 'gina')).toEqual([turn]);
		expect(left(bag, 'bob')).toEqual([turn, 'template: Its templates: only the GM keeps any.']);
		const thing = { kind: 'move', name: 'Hit' };
		const clocks = [{ id: 'a!b', label: 'Round', value: 2 }];
		const move = await read(
			json('Hit.json', { format: 2, dice: 'Cthulhu:English', thing, clocks })
		);
		const dice = 'move: Call of Cthulhu, 6th edition: this room goes on rolling by Plain dice.';
		expect(left(move, 'gina')).toEqual([dice]);
		expect(left(move, 'bob')).toEqual(['clock: Round: only the GM adds one to a room.', dice]);
	});
});
