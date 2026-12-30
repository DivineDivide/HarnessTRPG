import { describe, expect, it } from 'vitest';
import { newCharacter, newDoc, newId, valueOf, type Character, type Doc, type Row } from './doc';
import { apply, diff, equal, isChange, revert, type Op } from './sync';

const clone = <T>(v: T): T => structuredClone(v);

/** A row added to a character's first table, as a status is. */
function addRow(c: Character, id: string = newId()) {
	const t = c.fields.find((f) => f.kind === 'table');
	if (t) c.values[t.id] = [...(valueOf(c, t) as Row[]), { id, cells: { name: 'Hex' } }];
}

function party(names = ['Ann', 'Bo']): Doc {
	const doc = newDoc();
	doc.characters = names.map((n) => newCharacter(n, doc.templates[0]));
	return doc;
}

describe('diff and apply', () => {
	const edits: [string, (d: Doc) => void][] = [
		[
			'a value',
			(d) => (d.characters[0].values[d.characters[0].fields[0].id] = { cur: 3, max: 10 })
		],
		['a name', (d) => (d.characters[1].name = 'Bea')],
		['a box', (d) => (d.characters[0].fields[1].box = { x: 8, y: 8, w: 64, h: 64 })],
		['an added character', (d) => d.characters.push(newCharacter('Cy'))],
		['a removed character', (d) => d.characters.shift()],
		['a reorder', (d) => d.characters.reverse()],
		['a removed value', (d) => delete d.characters[0].values[d.characters[0].fields[0].id]],
		['tags', (d) => (d.characters[0].values.x = ['brave', 'tired'])],
		['a row', (d) => addRow(d.characters[0], 's')],
		['a clock', (d) => d.clocks[0].now++]
	];

	it.each(edits)('carries %s', (_, edit) => {
		const a = party();
		const b = clone(a);
		edit(b);
		const ops = diff(a, b);
		expect(ops.length).toBeGreaterThan(0);
		for (const op of ops) apply(a, op);
		expect(equal(a, b)).toBe(true);
	});

	it('addresses one field, not the character it sits on', () => {
		const a = party();
		const b = clone(a);
		b.characters[0].name = 'Anna';
		expect(diff(a, b)).toEqual([
			{ k: 'set', p: ['characters', a.characters[0].id, 'name'], v: 'Anna' }
		]);
	});

	it('names no order when a newcomer lands at the end anyway', () => {
		const a = party();
		const b = clone(a);
		b.characters.push(newCharacter('Cy'));
		expect(diff(a, b).map((op) => op.k)).toEqual(['set']);
	});

	it('drops an op whose target is gone', () => {
		const doc = party();
		const gone = { k: 'set' as const, p: ['characters', 'nobody', 'name'], v: 'x' };
		expect(apply(doc, gone)).toBe(false);
	});

	it('never changes the id an item in a list is kept by', () => {
		const doc = party();
		addRow(doc.characters[0], 'r');
		const c = doc.characters[0];
		const table = c.fields.find((f) => f.kind === 'table')!;
		const before = clone(doc);
		const ops: Op[] = [
			{ k: 'set', p: ['characters', c.id, 'id'], v: 'other' },
			{ k: 'del', p: ['characters', c.id, 'id'] },
			{ k: 'set', p: ['characters', c.id, 'values', table.id, 'r', 'id'], v: 'other' }
		];
		for (const op of ops) expect(apply(doc, op)).toBe(false);
		expect(doc).toEqual(before);
	});
});

it('carries any run of edits there and back again', () => {
	let seed = 7;
	const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
	const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
	const moves: ((d: Doc) => void)[] = [
		(d) => d.characters.length && (pick(d.characters).name = `n${Math.floor(rand() * 9)}`),
		(d) => {
			const c = d.characters.length && pick(d.characters);
			if (c && c.fields.length) c.values[pick(c.fields).id] = Math.floor(rand() * 9);
		},
		(d) => d.characters.push(newCharacter(`c${Math.floor(rand() * 99)}`, d.templates[0])),
		(d) => d.characters.length && d.characters.splice(Math.floor(rand() * d.characters.length), 1),
		(d) => d.characters.reverse(),
		(d) => {
			const c = d.characters.length && pick(d.characters);
			if (c && c.fields.length) c.fields.splice(Math.floor(rand() * c.fields.length), 1);
		},
		(d) => {
			if (d.characters.length < 2) return;
			const [c] = d.characters.splice(Math.floor(rand() * d.characters.length), 1);
			d.characters.splice(Math.floor(rand() * d.characters.length), 0, c);
		},
		(d) => d.characters.length && pick(d.characters).fields.reverse(),
		(d) => d.characters.length && addRow(pick(d.characters)),
		(d) => d.clocks[0].now++
	];

	for (let run = 0; run < 300; run++) {
		const before = party(['A', 'B', 'C']);
		const now = clone(before);
		for (let step = 0; step < 6; step++) pick(moves)(now);
		const after = clone(now);
		const [there, back] = [diff(before, after), diff(after, before)];
		const shown = clone(before);
		for (const op of there) apply(shown, op);
		expect(shown).toEqual(after);
		for (const op of back) apply(shown, op);
		expect(shown).toEqual(before);
	}
});

describe('revert', () => {
	it('undoes only what nobody has changed since', () => {
		const before = party();
		const after = clone(before);
		after.characters[0].name = 'mine';
		after.characters[1].name = 'mine too';
		const f = diff(before, after);
		const i = diff(after, before);
		const now = clone(after);
		now.characters[1].name = 'theirs';
		const back = revert(now, f, i);
		for (const op of back) apply(now, op);
		expect(now.characters.map((c) => c.name)).toEqual(['Ann', 'theirs']);
	});
});

describe('isChange', () => {
	it('refuses ops outside the document or onto a whole list', () => {
		const ok = { id: 'x', ops: [{ k: 'set', p: ['characters', 'c', 'name'], v: 'a' }] };
		expect(isChange(ok)).toBe(true);
		expect(isChange({ id: 'x', ops: [{ k: 'set', p: ['version'], v: 9 }] })).toBe(false);
		expect(isChange({ id: 'x', ops: [{ k: 'set', p: ['characters'], v: [] }] })).toBe(false);
		expect(isChange({ id: 'x', ops: [{ k: 'set', p: ['characters', '__proto__'], v: 1 }] })).toBe(
			false
		);
	});
});
