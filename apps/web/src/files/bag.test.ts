import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { View, ViewThing } from '../../worker/protocol';
import { Table } from '../../worker/table';
import showcase from '../../worker/testing/showcase.json';
import { told } from '../text';
import { firstPlace, leftHere, placesFor } from './adding';
import { becomes, read, type Bag } from './bag';

const file = (name: string, body: BlobPart, type = '') => new File([body], name, { type });
const json = (name: string, data: unknown) => file(name, JSON.stringify(data));
const book = async (fill: (sheet: ExcelJS.Worksheet) => void, name = 'Ada.xlsx') => {
	const wb = new ExcelJS.Workbook();
	fill(wb.addWorksheet('Card'));
	return file(name, (await wb.xlsx.writeBuffer()) as ArrayBuffer);
};

describe('a file someone brings', () => {
	it('is seen as what it becomes', async () => {
		const old = await read(json('Old.json', showcase));
		expect(becomes(old).join(', ')).toBe(
			'2 characters, 4 tables, 2 Moves from buttons, 1 clock, 1 template'
		);
		const lamp = await read(
			json('Lamp.json', { format: 2, thing: { kind: 'item', name: 'Lamp' } })
		);
		expect([lamp.name, becomes(lamp)]).toEqual(['Lamp', ['1 item']]);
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
		expect(becomes(bag)).toEqual(['1 character']);
	});

	it('is refused with what is wrong with it', async () => {
		const zip = new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9]);
		const wrong: [File | Promise<File>, string][] = [
			[file('a.xlsx', 'words'), 'it is no Excel workbook'],
			[file('a.xlsx', zip), 'it is no Excel workbook'],
			[file('a.docx', zip), 'it is no Excel workbook'],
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
		const left = (b: Bag, who: string) => leftHere(b, as(who)).map(told);
		const turn = 'Turn: this room has one of its own, which rules go by here.';
		expect(left(bag, 'gina')).toEqual([turn]);
		expect(left(bag, 'bob')).toEqual([turn, 'Its templates: only the GM keeps any.']);
		const thing = { kind: 'move', name: 'Hit' };
		const clocks = [{ id: 'a!b', label: 'Round', value: 2 }];
		const move = await read(
			json('Hit.json', { format: 2, dice: 'Cthulhu:English', thing, clocks })
		);
		const dice = 'Call of Cthulhu, 6th edition: this room goes on rolling by Plain dice.';
		expect(left(move, 'gina')).toEqual([dice]);
		expect(left(move, 'bob')).toEqual(['Round: only the GM adds one to a room.', dice]);
	});
});
