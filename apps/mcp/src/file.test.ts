import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fromCsv, fromJson, MARK, readList } from './file';

const rows = (list: ReturnType<typeof fromCsv>) =>
	list.entries.map((x) => [x.at, ...x.cells.values()]);

describe('a list in a CSV file', () => {
	it('keeps commas, quotes and lines inside quotes, and counts lines as an editor does', () => {
		const list = fromCsv(
			'Name,HP,Notes\r\nGoblin,7,"Says ""hi"", runs"\r\n\r\nHag,31,"one\ntwo"\r\nImp,3,5" tall\r\n'
		);
		expect(list.columns).toEqual(['Name', 'HP', 'Notes']);
		expect(rows(list)).toEqual([
			['line 2', 'Goblin', '7', 'Says "hi", runs'],
			['line 4', 'Hag', '31', 'one\ntwo'],
			['line 6', 'Imp', '3', '5" tall']
		]);
	});

	it('leaves out the empty rows and columns that a spreadsheet writes beside a list', () => {
		const list = fromCsv('Name,HP,,\nGoblin,7,,\n,,,\n');
		expect(list.columns).toEqual(['Name', 'HP']);
		expect(rows(list)).toEqual([['line 2', 'Goblin', '7']]);
	});

	it.each([
		['Name,HP\nGoblin,7,Bite, claw', /Line 2 has 4 cells, and the first line names 2/],
		['Name,HP\nGoblin', /Line 2 has 1 cells/],
		['Name,HP\nHag,1\nGoblin,"7\nImp,3', /Line 3: a quote " is opened/],
		['Name,,HP\nGoblin,x,7', /Column 2 of the file has no name/],
		['Name,HP,hp\nGoblin,7,8', /two columns called hp/]
	])('refuses %j, and says where', (text, why) => expect(() => fromCsv(text)).toThrow(why));
});

describe('a list in a JSON file', () => {
	it('takes a list of objects, each with what it has', () => {
		const list = fromJson('[{"Name":"Goblin","HP":7},{"Name":"Hag","Tags":["old"]}]');
		expect(list.columns).toEqual(['Name', 'HP', 'Tags']);
		expect(rows(list)).toEqual([
			['entry 1', 'Goblin', 7],
			['entry 2', 'Hag', ['old']]
		]);
	});

	it.each(['{"Name":"Goblin"}', '[1]', '[[1]]', '[null]'])('refuses %s', (text) =>
		expect(() => fromJson(text)).toThrow(/list of objects/)
	);
	it('refuses what is no JSON', () => expect(() => fromJson('[{')).toThrow(/no valid JSON/));
});

describe('where a file may be read from', () => {
	let top = '';
	const at = (name: string, text: string | Uint8Array = 'Name\nGoblin') => {
		const file = join(top, name);
		mkdirSync(join(file, '..'), { recursive: true });
		writeFileSync(file, text);
		return file;
	};
	beforeEach(() => {
		top = mkdtempSync(join(tmpdir(), 'campaign-'));
		at(`mine/${MARK}`, '{}');
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		rmSync(top, { recursive: true });
	});

	it('reads a file however deep in a campaign folder, and one named from where the agent works', () => {
		expect(readList(at('mine/data/deep/a.csv')).entries).toHaveLength(1);
		vi.stubEnv('CLAUDE_PROJECT_DIR', join(top, 'mine'));
		expect(readList('data/deep/a.csv').entries).toHaveLength(1);
	});

	it('reads none outside of one, also when a link or a path in the folder leads there', () => {
		const secret = at('secret.csv');
		symlinkSync(secret, join(top, 'mine/link.csv'));
		for (const file of [secret, join(top, 'mine/link.csv'), join(top, 'mine/../secret.csv')])
			expect(() => readList(file)).toThrow(/not in a campaign folder/);
	});

	it('refuses what is no such list', () => {
		expect(() => readList(join(top, 'mine/none.csv'))).toThrow(/There is no file/);
		expect(() => readList(at('mine/a.txt'))).toThrow(/neither a .csv nor/);
		expect(() => readList(at('mine/b.csv', 'Name\n'))).toThrow(/holds no rows/);
		expect(() => readList(at('mine/c.csv', 'x'.repeat(5_000_001)))).toThrow(/too big/);
		// Goblin in Big5, as an older Excel writes Chinese.
		expect(() => readList(at('mine/d.csv', Uint8Array.of(0xad, 0xf5, 0xba)))).toThrow(/UTF-8/);
		mkdirSync(join(top, 'mine/e.csv'));
		expect(() => readList(join(top, 'mine/e.csv'))).toThrow(/is no file/);
	});

	it('reads past the mark that Excel puts first', () =>
		expect(readList(at('mine/f.csv', '\ufeffName\nGoblin')).columns).toEqual(['Name']));
});
