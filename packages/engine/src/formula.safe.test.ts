// What keeps a formula to what it may read, and to an end.
import { describe, expect, it } from 'vitest';
import { evaluate, parse, recast, suggest, work, type Sheet } from './formula';

const blank: Sheet = { fields: [], values: {} };

describe('where not every formula may read everything', () => {
	const box = { x: 0, y: 0, w: 96, h: 56 };
	const own = { id: 'out', label: 'Out', kind: 'formula' as const, tab: 't', box };
	const sheet = (read: Partial<Sheet> = {}): Sheet => ({
		fields: [own],
		values: {},
		other: () => undefined,
		...read
	});

	it('asks who may read what, and which answer a formula field has', () => {
		const asked: string[] = [];
		const s = sheet({
			other: (character, field) => {
				asked.push(`${character}!${field}`);
				return character === 'gm' ? sheet({ answer: () => 7 }) : undefined;
			}
		});
		expect(work(s, '@{gm!out} + 1')).toBe(8);
		expect(work(s, '@{bea!hp}')).toMatchObject({ err: '#REF!' });
		expect(asked).toEqual(['gm!out', 'bea!hp']);
	});

	it('answers the same for a name nobody has as for one it may not read', () => {
		expect(work(sheet(), '[Nobody]!HP')).toMatchObject({ err: '#REF!' });
	});

	it('is blank without a formula, and says when one cannot be read', () => {
		expect(work(sheet(), ' ')).toBe(null);
		expect(work(sheet(), '1+')).toMatchObject({ err: '#ERROR!' });
	});

	it('puts something else for what a formula names or quotes, however broken it is', () => {
		const seen: unknown[] = [];
		const text = '@{gm!hp}.max + [Bea Lee]!HP & HP & "he said ""no""" * (12';
		const out = recast(text, (m) => {
			seen.push(m.k === 'ref' ? m.id : m.k === 'str' ? m.v : [m.of, m.s]);
			return m.k === 'ref' ? '#REF!' : undefined;
		});
		expect(out).toBe('#REF! + [Bea Lee]!HP & HP & "he said ""no""" * (12');
		expect(seen).toEqual(['gm!hp', ['Bea Lee', 'HP'], [undefined, 'HP'], 'he said "no"']);
		expect(recast('"never closed', () => '…')).toBe('…');
	});

	it('offers all of a character’s labels right after its name', () => {
		const known = ['HP', 'Might'].map((label) => ({ id: label, label, of: 'Bram' }));
		expect(suggest('1+Bram!', 7, known)).toEqual({ from: 7, options: ['HP', 'Might'] });
		expect(suggest('1+Bram!S', 8, known).options).toEqual([]);
		expect(suggest('!', 1, known).options).toEqual([]);
	});
});

describe('a formula that would never end', () => {
	const quick = (text: string) => {
		const at = performance.now();
		const v = work(blank, text);
		expect(performance.now() - at).toBeLessThan(1000);
		return v;
	};

	it('reads a pattern of many stars at once', () => {
		const long = 'REPT("a", 32766)';
		expect(quick(`COUNTIF(${long}, "*a*a*a*a*a*b")`)).toBe(0);
		expect(quick(`COUNTIF(${long} & "b", "*a*a*A?a*b")`)).toBe(1);
		expect(quick('COUNTIF("50% ~*?", "5?% ~~~*~?*")')).toBe(1);
		expect(quick('COUNTIF("abc", "a*bd")')).toBe(0);
	});

	it('reads a long text that is almost a number', () => {
		expect(quick('(REPT("1", 32766) & "x") + 1')).toMatchObject({ err: '#VALUE!' });
	});

	it('makes no text longer than a cell of Excel holds', () => {
		const long = 'REPT("a", 20000)';
		for (const text of [`${long} & ${long}`, `CONCAT(${long}, ${long})`])
			expect(quick(text)).toMatchObject({ err: '#VALUE!' });
		expect(quick(`TEXTJOIN(${long}, TRUE, "x", "y", "z")`)).toMatchObject({ err: '#VALUE!' });
		expect(quick('LEN(REPT("a", 16383) & REPT("b", 16384))')).toBe(32767);
	});

	it('repeats nothing outside a rule, and little inside one', () => {
		const nested = 'SUM(100#SUM(100#SUM(100#SUM(100#SUM(100#1)))))';
		expect(quick(nested)).toMatchObject({ err: '#VALUE!' });
		expect(evaluate(parse(nested), blank, () => 1)).toMatchObject({ err: '#NUM!' });
	});
});
