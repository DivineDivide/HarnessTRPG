import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BUILT_IN } from '../worker/fields';
import type { ViewColumn, ViewThing } from '../worker/protocol';
import { link, read, say, type Words } from '../worker/say';
import { KINDS, startFields } from '../worker/tree';
import { wiresOf } from './detail/wires';
import type { Game } from './game.svelte';
import { cellField, columnField } from './kinds/table/table';
import { speak } from './language.svelte';
import { KNOWN, named } from './named';
import { brief, causes, drivenBy, hints } from './rules/hint';
import { itemsOf } from './sheet/items';
import { fieldLabel, fieldName, told } from './text';
import zh from './zh';

const label = (name: string) => fieldLabel({ label: name });
const ada = link({ id: 'ada', name: 'Ada' });

beforeAll(async () => {
	vi.stubGlobal('document', { documentElement: {} });
	await speak('zh');
});
afterAll(() => vi.unstubAllGlobals());

describe('the names that the site gives', () => {
	it('are all known, what a new thing starts with and what is found by name', () => {
		const started = KINDS.flatMap((kind) => startFields(kind).map((f) => f.label));
		const code = globSync('{src,worker}/**/*.{ts,svelte}', { cwd: join(import.meta.dirname, '..') })
			.filter((file) => !/test|zh\//.test(file))
			.map((file) => readFileSync(join(import.meta.dirname, '..', file), 'utf8'))
			.join('\n');
		const found = [...code.matchAll(/\b(?:fieldOf|wordsOf)\([^()]*'(\w+)'\)/g)].map((m) => m[1]);
		expect(found).toEqual(expect.arrayContaining(['Size', 'Picture', 'Dice', 'Result']));
		expect([...started, ...found].filter((name) => !BUILT_IN.includes(name))).toEqual([]);
	});

	it('each have a word of their own in Chinese', () => {
		const words = BUILT_IN.map(label);
		expect(words.filter((word) => /[a-z]/i.test(word))).toEqual([]);
		expect(new Set(words).size).toBe(BUILT_IN.length);
	});
});

describe('a field on the page', () => {
	it('is called as it was written unless it is spelled as a built-in one', () => {
		for (const own of ['Strength', 'hp', '**HP**', 'HP max', 'Table', '圖片', ''])
			expect(label(own)).toBe(own);
		expect([label('Picture'), fieldName({ label: 'HP' })]).toEqual(['圖片', '生命']);
		expect(fieldName({ label: '**Luck**' })).toBe('Luck');
	});

	it('is no column, which keeps its name', () => {
		const c = { id: 'c', name: 'Notes', kind: 'text' } as ViewColumn;
		expect(fieldName(columnField(c, []))).toBe('Notes');
		expect(fieldName(cellField(c, { id: 'r', cells: {} }, c.name))).toBe('Notes');
	});
});

describe('a line of the log', () => {
	const on = (text: Words) => say('{thing}: {text}', { thing: ada, text });

	it.each<[string, Words, string]>([
		[
			'a change',
			on(say('{field} {was} → {now}', { field: 'Columns', was: '12', now: '14' })),
			'Ada：欄 12 → 14'
		],
		[
			'a new name',
			on(say('{was} is now {now}', { was: 'Size', now: 'Bulk' })),
			'Ada：大小 改名為 Bulk'
		],
		[
			'a list',
			on(say('{fields} added', { fields: 'HP, Luck, Notes' })),
			'Ada：新增 生命, Luck, 筆記'
		],
		[
			'what rules did',
			on(
				say('{a}, {b}', {
					a: say('{field} {was} → {now}', { field: 'HP', was: '9/9', now: '4/9' }),
					b: 'Statuses + Poison, Statuses - Stun, Statuses Burn: Left 3 → 2'
				})
			),
			'Ada：生命 9/9 → 4/9，狀態 + Poison, 狀態 - Stun, 狀態 Burn: Left 3 → 2'
		],
		['a text with an arrow', on('Notes "a → b" → "c"'), 'Ada：筆記 "a → b" → "c"'],
		[
			'a rule that failed in a row',
			say('the rule on {field} failed. {why}', {
				field: 'Statuses, Poison, Left',
				why: say('{why}.', { why: say('{name} has no .{part}', { name: 'HP', part: 'top' }) })
			}),
			'狀態, Poison, Left 的規則失敗了。生命 沒有 .top。'
		],
		[
			'and in a row that has no name to tell',
			say('the rule on {field} failed. {why}', {
				field: say('{a}, {b}', {
					a: say('{a}, {b}', { a: 'Statuses', b: say('a row') }),
					b: 'Size'
				}),
				why: ''
			}),
			'狀態，一列，Size 的規則失敗了。'
		],
		[
			'a rule on another thing',
			say('The rule on {field} fails. {why}', {
				field: 'Ada: HP',
				why: say('It divides by zero.')
			}),
			'Ada: 生命 的規則會失敗。除以零。'
		],
		[
			'where a list comes from',
			on(say('{what} now draws on {source}', { what: 'Text: Notes', source: 'Text: Statuses' })),
			'Ada：文字: Notes 現在以 Text: 狀態 為來源'
		],
		['a clock', say('{clock} stays at {n}', { clock: on('Rows'), n: 3 }), 'Ada：列 停在 3'],
		[
			'a draft of an agent',
			say('with an agent: {what}', {
				what: say('{thing}: another look or place for {what}', {
					thing: 'Ada',
					what: 'Picture, HP'
				})
			}),
			'透過 AI 代理：Ada：圖片, 生命 的外觀或位置有變更'
		]
	])('calls it by the reader’s word: %s', (_, words, chinese) => {
		expect(told(words)).toBe(chinese);
	});

	it.each<[string, Words]>([
		['a thing', say('removes {thing}', { thing: 'Notes' })],
		['a thing that is a link', say('takes {thing}', { thing: link({ id: 'n', name: 'Text' }) })],
		['a thing’s old name', say('{was} is now {now}', { was: 'Notes', now: ada })],
		['a person', say('makes {who} a GM', { who: 'Dice' })],
		['a column', say('{field}: {column} added', { field: 'Weapons', column: 'Size' })],
		['a row', say('{row} added to {field}', { row: 'Dice', field: 'Loot' })],
		['a value', say('{field} {was} → {now}', { field: 'Shows', was: 'Text', now: 'Picture' })],
		['a table that begins alike', on('Dice bag Bone: Qty 3 → 2, Size chart + Big')],
		['a field that begins alike', on(say('{field} changed', { field: 'HP: max' }))],
		['what a Move came to', on('HP is safe')],
		['what a dice text asked for', say('No field {field}.', { field: 'Size' })]
	])('leaves what somebody wrote: %s', (_, words) => {
		expect(told(words)).toBe(read(words, (p) => zh[p] ?? p));
	});

	it('leaves what somebody says', () => {
		expect(told('Hm · Statuses Poison')).toBe('Hm · Statuses Poison');
	});

	it('is kept as it came, and is the same in English', () => {
		const words = on(say('{field} changed', { field: 'Picture' }));
		const was = structuredClone(words);
		expect(named(words, (p) => p)).toEqual(was);
		told(words);
		expect(words).toEqual(was);
	});

	it('goes by phrases that are still said', () => {
		expect(KNOWN.filter((p) => !Object.hasOwn(zh, p))).toEqual([]);
	});
});

describe('hints, links and a sheet', () => {
	const thing = (id: string, name: string, more: object = {}) =>
		({ id, name, kind: 'character', parent: 'room', inside: true, fields: [], ...more }) as never;
	const states = {
		...{ id: 'states', label: 'Statuses', kind: 'table', value: [] },
		columns: [
			{
				id: 'size',
				name: 'Size',
				kind: 'number',
				rules: [{ when: { press: 'cure' }, then: [''] }]
			},
			{ id: 'cure', name: 'Cure', kind: 'button' }
		]
	};
	const mira: ViewThing = thing('mira', 'Mira', {
		fields: [{ id: 'hp', label: 'HP', kind: 'number', value: 7 }, states]
	});
	const bo: ViewThing = thing('bo', 'Bo', {
		fields: [{ id: 'half', label: 'Half', kind: 'formula', formula: '@{mira!hp}/2', value: '3' }]
	});
	const things = new Map([mira, bo].map((x) => [x.id, x]));
	const game = { things, conn: { view: { room: 'room' } } } as unknown as Game;

	it('call a built-in field by the reader’s word, and its columns by their names', () => {
		const rules = [
			{ on: 'mira', field: 'hp', then: ['@hp -= 1d6'] },
			{ on: 'mira', field: 'states', column: 'size' }
		];
		expect(hints(game, mira, rules)).toEqual(['生命 -= 1d6', '狀態: Size 改變']);
		expect(hints(game, bo, rules)[0]).toBe('Mira: 生命 -= 1d6');
		expect(brief(game, mira, rules)).toEqual(['擲 1d6', '生命 改變', '狀態: Size 改變']);
		expect(causes(game, mira).map((o) => o.label)).toEqual(['狀態 的 Cure']);
		expect(drivenBy(game, mira, mira.fields[1], 'cure').map((x) => x.label)).toEqual([
			'狀態: Size'
		]);
	});

	it('name both ends of what reads what', () => {
		expect(wiresOf(things, bo).takes[0].links).toEqual([{ by: 'Half', of: '生命' }]);
	});

	it('name what stands on a sheet', () => {
		const box = { x: 0, y: 0, w: 160, h: 88 };
		const sheet = { ...mira, tabs: [{ id: 'one', name: 'One' }] };
		const fields = mira.fields.map((f) => ({ ...f, tab: 'one', box }));
		expect(itemsOf({ ...sheet, fields } as ViewThing, []).placed.map((i) => i.name)).toEqual([
			'生命',
			'狀態'
		]);
	});
});
