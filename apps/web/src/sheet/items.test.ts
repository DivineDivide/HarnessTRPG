import { describe, expect, it } from 'vitest';
import type { ViewThing } from '../../worker/protocol';
import { itemsOf, sheetSize, tooNarrow } from './items';

const box = { x: 0, y: 0, w: 160, h: 88 };
const thing = (more: Partial<ViewThing>) =>
	({ id: 'a', kind: 'character', name: 'Ash', fields: [], inside: true, ...more }) as ViewThing;
const sheet = thing({
	tabs: [{ id: 'one', name: 'One' }],
	fields: [
		{ id: 'hp', label: 'HP', kind: 'number', value: 1, tab: 'one', box },
		{ id: 'mp', label: 'MP', kind: 'number', value: 1, tab: 'gone', box },
		{ id: 'xp', label: 'XP', kind: 'number', value: 1 }
	]
});
const bag = (id: string, tab?: string) =>
	thing({ id, name: id, ...(tab && { spot: { tab, box } }) });

describe('itemsOf', () => {
	it('loses nothing: what stands on no tab that is there has no place', () => {
		const { placed, fields, things } = itemsOf(sheet, [
			bag('b', 'one'),
			bag('c', 'gone'),
			bag('d')
		]);
		expect(placed.map((i) => i.id)).toEqual(['hp', 'b']);
		expect(fields.map((f) => f.id)).toEqual(['mp', 'xp']);
		expect(things.map((t) => t.id)).toEqual(['c', 'd']);
	});
});

describe('the window of a sheet', () => {
	it('opens big enough to show it, and only once it is arranged', () => {
		expect(sheetSize(thing({}), [])).toBeUndefined();
		const wide = thing({ ...sheet, fields: [{ ...sheet.fields[0], box: { ...box, w: 640 } }] });
		expect(sheetSize(wide, [])![0]).toBe(674);
	});

	it('is a column where the sheet would be too small to read, never where there is room', () => {
		expect(tooNarrow([{ ...box, w: 512 }], 360)).toBe(true);
		expect(tooNarrow([{ ...box, w: 512 }], 450)).toBe(false);
		expect(tooNarrow([{ ...box, w: 4000 }], 480)).toBe(false);
		expect(tooNarrow([box], 300)).toBe(false);
	});
});
