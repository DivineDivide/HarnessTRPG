import { describe, expect, it } from 'vitest';
import { across, coords, icons, keepOn, put, spotsOf, squareOf, SQUARE, type Place } from './board';
import {
	globalId,
	newCharacter,
	newDoc,
	newId,
	valueOf,
	VERSION,
	type Character,
	type Column,
	type Doc,
	type Field,
	type Row
} from './doc';
import { compile, names, result } from './formula';
import { compileRule, fire, sheetOf } from './rules';

const tab = { id: 't1', name: 'Main' };
const box = { x: 0, y: 0, w: 160, h: 88 };

/**
 * A character carrying a field per label, valued as `at` says; a label `at` has no value for
 * is left blank, which `blank` makes 0. Ids are its own, as two templates' would differ.
 */
function token(
	name: string,
	at: Record<string, number | string>,
	kinds: Record<string, 'number' | 'image'> = {}
): Character {
	const fields: Field[] = Object.keys(at).map((label) => ({
		id: `${name}.${label}`,
		label,
		kind: kinds[label] ?? 'number',
		tab: tab.id,
		box
	}));
	return {
		id: name.toLowerCase(),
		name,
		tabs: [tab],
		fields,
		values: Object.fromEntries(fields.map((f) => [f.id, at[f.label]]))
	};
}

/** A GM-only character holding one table of mobs, drawn on by a board's Rows from. */
function mobs(rows: Record<string, number | string>[]): { c: Character; from: string } {
	const columns: Column[] = [
		{ id: 'c.name', name: 'Name', kind: 'text' },
		{ id: 'c.across', name: 'Across', kind: 'number' },
		{ id: 'c.down', name: 'Down', kind: 'number' },
		{ id: 'c.size', name: 'Size', kind: 'number' },
		{ id: 'c.face', name: 'Face', kind: 'image' }
	];
	const table: Field = {
		id: 'mobs.table',
		label: 'Mobs',
		kind: 'table',
		tab: tab.id,
		box,
		columns
	};
	const c: Character = {
		id: 'mobs',
		name: 'GM',
		hidden: true,
		tabs: [tab],
		fields: [table],
		values: {
			[table.id]: rows.map((r, i) => ({
				id: `r${i + 1}`,
				cells: Object.fromEntries(
					Object.entries(r).map(([n, v]) => [columns.find((x) => x.name === n)!.id, v])
				)
			})) as Row[]
		}
	};
	return { c, from: globalId(c, table) };
}

const room = (...characters: Character[]): Doc => ({
	version: VERSION,
	clocks: [],
	templates: [],
	characters
});

type On = Parameters<typeof spotsOf>[1];
const on: On = { across: 'Across', down: 'Down' };
const stood = (doc: Doc, f: On = on, gm = true) =>
	spotsOf(doc, f, gm)
		.spots.map((s) => `${s.name}@${s.x},${s.y}`)
		.sort();

describe('spotsOf', () => {
	it('stands a character on the square its own two fields name', () => {
		expect(stood(room(token('Ash', { Across: 2, Down: 3 })))).toEqual(['Ash@2,3']);
	});

	it('finds the fields by label, so one board draws two templates at once', () => {
		const doc = room(token('Ash', { Across: 1, Down: 1 }), token('Goblin', { across: 4, DOWN: 4 }));
		expect(stood(doc)).toEqual(['Ash@1,1', 'Goblin@4,4']);
	});

	it('leaves a character without both number fields off the board, not in the tray', () => {
		const board = spotsOf(room(token('GM', { Across: 2 })), on, true);
		expect(board.spots).toEqual([]);
		expect(board.loose).toEqual([]);
	});

	it('takes a blank coordinate, which is 0, for a character not yet placed', () => {
		const board = spotsOf(room(token('Ash', { Across: 2, Down: 0 })), on, true);
		expect(board.spots).toEqual([]);
		expect(board.loose.map((t) => t.name)).toEqual(['Ash']);
	});

	it('draws a hidden character for a GM alone', () => {
		const doc = room({ ...token('Boss', { Across: 6, Down: 1 }), hidden: true as const });
		expect(stood(doc, on, true)).toEqual(['Boss@6,1']);
		expect(stood(doc, on, false)).toEqual([]);
	});

	it('draws nothing until the board names both of its fields', () => {
		const doc = room(token('Ash', { Across: 2, Down: 3 }));
		expect(spotsOf(doc, { across: 'Across' }, true).spots).toEqual([]);
		expect(spotsOf(doc, {}, true).spots).toEqual([]);
	});

	it("takes a token's face from the image field its icon names", () => {
		const doc = room(
			token('Ash', { Across: 2, Down: 3, Face: 'data:image/png;base64,x' }, { Face: 'image' })
		);
		const [s] = spotsOf(doc, { ...on, icon: 'Face' }, true).spots;
		expect(s.icon).toBe('data:image/png;base64,x');
		expect(spotsOf(doc, on, true).spots[0].icon).toBeUndefined();
	});

	it('stands a token as many squares across as its size field says', () => {
		const doc = room(token('Troll', { Across: 2, Down: 3, Size: 2 }));
		expect(spotsOf(doc, { ...on, span: 'Size' }, true).spots[0].span).toBe(2);
		expect(spotsOf(doc, on, true).spots[0].span).toBe(1);
	});

	it('gives one square to a size under two, and to a character carrying none', () => {
		const big: On = { ...on, span: 'Size' };
		expect(
			spotsOf(room(token('Ash', { Across: 1, Down: 1, Size: 0 })), big, true).spots[0].span
		).toBe(1);
		expect(spotsOf(room(token('Ash', { Across: 1, Down: 1 })), big, true).spots[0].span).toBe(1);
	});

	it("sizes a table's row by the column of that name", () => {
		const { c, from } = mobs([
			{ Name: 'Dragon', Across: 4, Down: 4, Size: 3 },
			{ Name: 'Goblin', Across: 7, Down: 2 }
		]);
		const spots = spotsOf(room(c), { ...on, span: 'Size', from }, true).spots;
		expect(spots.map((s) => `${s.name}x${s.span}`)).toEqual(['Dragonx3', 'Goblinx1']);
	});

	it("stands a table's rows on the same board, by the same two names", () => {
		const { c, from } = mobs([
			{ Name: 'Goblin', Across: 4, Down: 4 },
			{ Name: 'Ogre', Across: 7, Down: 2 }
		]);
		const doc = room(token('Ash', { Across: 2, Down: 3 }), c);
		expect(stood(doc, { ...on, from })).toEqual(['Ash@2,3', 'Goblin@4,4', 'Ogre@7,2']);
	});

	it("draws a GM table's rows for a player, though not the GM's own token", () => {
		const { c, from } = mobs([{ Name: 'Goblin', Across: 4, Down: 4 }]);
		const doc = room(token('Ash', { Across: 2, Down: 3 }), c);
		expect(stood(doc, { ...on, from }, false)).toEqual(['Ash@2,3', 'Goblin@4,4']);
	});

	it("keeps a hidden table's unplaced row out of a player's tray, placed ones in", () => {
		const { c, from } = mobs([{ Name: 'Goblin', Across: 4, Down: 4 }, { Name: 'Dragon' }]);
		const doc = room(c);
		const player = spotsOf(doc, { ...on, from }, false);
		expect(player.spots.map((t) => t.name)).toEqual(['Goblin']);
		expect(player.loose).toEqual([]);
		expect(spotsOf(doc, { ...on, from }, true).loose.map((t) => t.name)).toEqual(['Dragon']);
	});

	it("keeps a shown character's unplaced row in the tray for everyone", () => {
		const { c, from } = mobs([{ Name: 'Crate' }]);
		const doc = room({ ...c, hidden: undefined });
		expect(spotsOf(doc, { ...on, from }, false).loose.map((t) => t.name)).toEqual(['Crate']);
	});

	it("keeps a player's own unplaced character in their tray", () => {
		const doc = room(token('Ash', { Across: 0, Down: 0 }));
		expect(spotsOf(doc, on, false).loose.map((t) => t.name)).toEqual(['Ash']);
	});

	it('leaves a row with no coordinates in the tray, and takes its face from its column', () => {
		const { c, from } = mobs([
			{ Name: 'Goblin', Across: 4, Down: 4, Face: 'data:image/png;base64,g' },
			{ Name: 'Ogre' }
		]);
		const board = spotsOf(room(c), { ...on, from, icon: 'Face' }, true);
		expect(board.spots.map((s) => s.icon)).toEqual(['data:image/png;base64,g']);
		expect(board.loose.map((t) => t.name)).toEqual(['Ogre']);
	});
});

describe('put', () => {
	it("writes a character's own two fields", () => {
		const doc = room(token('Ash', { Across: 2, Down: 3 }));
		const { place } = spotsOf(doc, on, true).spots[0];
		put(doc, place, 5, 6);
		expect(stood(doc)).toEqual(['Ash@5,6']);
	});

	it("writes a row's own two cells", () => {
		const { c, from } = mobs([{ Name: 'Goblin', Across: 4, Down: 4 }]);
		const doc = room(c);
		const { place } = spotsOf(doc, { ...on, from }, true).spots[0];
		put(doc, place, 1, 2);
		expect(stood(doc, { ...on, from })).toEqual(['Goblin@1,2']);
	});

	it('writes nothing where the token is gone', () => {
		const doc = room(token('Ash', { Across: 2, Down: 3 }));
		const gone: Place = { character: 'nobody', across: 'a', down: 'd' };
		expect(() => put(doc, gone, 1, 1)).not.toThrow();
		expect(stood(doc)).toEqual(['Ash@2,3']);
	});
});

describe('squareOf', () => {
	it('falls back to one square for a board that names none, or names nonsense', () => {
		expect(squareOf({})).toBe(SQUARE);
		expect(squareOf({ square: 0 })).toBe(SQUARE);
		expect(squareOf({ square: 32 })).toBe(32);
	});
});

describe('a token of a scene', () => {
	it('fills one to eight whole squares, whatever its size says', () => {
		expect([2, 1, 0, -3, 2.4, 99, NaN, '3', undefined].map(across)).toEqual([
			2, 1, 1, 1, 2, 8, 1, 1, 1
		]);
	});

	it('stays whole on its map, and in reach when it is bigger than that', () => {
		expect(keepOn(11, 2, 12)).toBe(10);
		expect(keepOn(-1, 2, 12)).toBe(0);
		expect(keepOn(3.5, 1, 12)).toBe(3.5);
		expect(keepOn(2, 8, 5)).toBe(0);
	});
});

describe('coords and icons', () => {
	it('name every number and image field and column in the room, each once', () => {
		const { c } = mobs([{ Name: 'Goblin' }]);
		const doc = room(token('Ash', { Across: 1, Down: 1, Face: '' }, { Face: 'image' }), c);
		expect(coords(doc)).toEqual(['Across', 'Down', 'Size']);
		expect(icons(doc)).toEqual(['Face']);
	});
});

/** Phase 4: reach is read by a formula and changed by a rule, with nothing new to build. */
describe('reach', () => {
	const add = (c: Character, label: string, kind: Field['kind'], value?: unknown): Field => {
		const f: Field = { id: newId(), label, kind, tab: c.tabs[0].id, box };
		c.fields.push(f);
		if (value !== undefined) c.values[f.id] = value as never;
		return f;
	};

	/** Ash at 2,3 and Boss at 5,3, each on a board the GM's page holds. */
	function fight() {
		const doc = newDoc();
		const ash = newCharacter('Ash');
		const boss = newCharacter('Boss');
		const stage = newCharacter('Battlefield');
		doc.characters.push(stage, ash, boss);
		for (const [c, x, y] of [
			[ash, 2, 3],
			[boss, 5, 3]
		] as const) {
			add(c, 'Across', 'number', x);
			add(c, 'Down', 'number', y);
		}
		const board = add(stage, 'Battlefield', 'board');
		Object.assign(board, { across: 'Across', down: 'Down' });
		stage.values[board.id] = '';
		return { doc, ash, boss, stage, board };
	}

	it('measures the squares between two tokens, counting a diagonal as one', () => {
		const { doc, ash } = fight();
		const reach = add(ash, 'Reach', 'formula');
		reach.formula = compile(
			'MAX(ABS(Across - Boss!Across), ABS(Down - Boss!Down))',
			names(sheetOf(doc, ash))
		);
		expect(result(sheetOf(doc, ash), reach.id)).toBe(3);
	});

	it("moves a player's own token when a rule on it hears the GM's button", () => {
		const { doc, ash, stage } = fight();
		const push = add(stage, 'Push', 'button');
		const across = ash.fields.find((f) => f.label === 'Across')!;
		(across.rules ??= []).push(
			compileRule(
				{ id: newId(), when: { press: globalId(stage, push) }, then: ['Across += 1'] },
				names(sheetOf(doc, ash))
			)
		);
		fire(doc, { press: { character: stage.id, field: push.id } }, () => 1);
		expect(valueOf(ash, across)).toBe(3);
	});

	it('makes a pressed token the board’s own, logged and heard by its rules', () => {
		const { doc, ash, stage, board } = fight();
		const picks = add(stage, 'Picks', 'number', 0);
		(picks.rules ??= []).push(
			compileRule(
				{ id: newId(), when: { press: board.id }, then: ['Picks += 1'] },
				names(sheetOf(doc, stage))
			)
		);
		fire(doc, { press: { character: stage.id, field: board.id, token: ash.id } }, () => 1);
		expect(valueOf(stage, board)).toBe(ash.id);
		expect(valueOf(stage, picks)).toBe(1);
		expect(doc.log?.at(-1)?.text).toContain('Battlefield — → Ash');
	});

	it('does nothing when the token pressed is already the board’s own', () => {
		const { doc, ash, stage, board } = fight();
		const act = { press: { character: stage.id, field: board.id, token: ash.id } };
		expect(fire(doc, act, () => 1).ops.length).toBeGreaterThan(0);
		expect(fire(doc, act, () => 1)).toEqual({ ops: [], undo: [], why: undefined });
	});
});
