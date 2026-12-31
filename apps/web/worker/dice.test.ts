import { describe, expect, it } from 'vitest';
import { read } from './say';
import { dotCommand, fairDice, fill, roll } from './dice';

/** Dice that come up the given faces in order. */
const faces = (...queue: number[]) => {
	return () => queue.shift()!;
};

describe('roll', () => {
	it('judges a check on the dice the room gives it', () => {
		expect(roll('CC<=50', 'Cthulhu:English', faces(30)).text).toBe('(1D100<=50) → 30 → Success');
		expect(roll('CC<=50', 'Cthulhu:English', faces(72)).text).toBe('(1D100<=50) → 72 → Failure');
		expect(roll('CC<=50', 'Cthulhu:English', faces(4)).text).toBe('(1D100<=50) → 4 → Special');
	});

	it('answers in English under every set of rules', () => {
		expect(roll('2d6+3', 'DiceBot', faces(5, 2)).text).toBe('(2D6+3) → 7[5,2]+3 → 10');
		expect(roll('1d100<=40', 'DiceBot', faces(41)).text).toBe('(1D100<=40) → 41 → Failure');
		const hit = roll('AT+5>=12', 'DungeonsAndDragons5', faces(20)).text;
		expect(hit).toMatch(/^[\x20-\x7e→]+$/);
	});

	it('marks a secret roll, and refuses what is not dice', () => {
		expect(roll('s1d6', 'DiceBot', faces(3))).toEqual({
			text: '(1D6) → 3',
			secret: true,
			drawn: { ask: '1d6', faces: [[6, 3]], out: '3' }
		});
		expect(() => roll('hello', 'DiceBot', faces())).toThrow(`"hello" isn't dice`);
		expect(() => roll('CC<=50', 'DiceBot', faces())).toThrow("isn't dice");
		expect(() => roll('1d6'.padEnd(300, '+1'), 'DiceBot', faces(1))).toThrow("isn't dice");
	});
});

describe('a roll as it is drawn', () => {
	const drawn = (command: string, rules: Parameters<typeof roll>[1], ...f: number[]) =>
		roll(command, rules, faces(...f)).drawn;

	it('tells its dice, what was added and what it came to', () => {
		expect(drawn('2d6+3', 'DiceBot', 4, 6)).toEqual({
			ask: '2d6+3',
			faces: [
				[6, 4],
				[6, 6]
			],
			plus: 3,
			out: '13'
		});
		const each = drawn('1d4+1d8+1d10+1d12', 'DiceBot', 3, 7, 4, 11);
		expect(each).toMatchObject({ faces: [4, 8, 10, 12].map((s, i) => [s, [3, 7, 4, 11][i]]) });
		expect(each).toMatchObject({ out: '25' });
		expect(each).not.toHaveProperty('plus');
	});

	it('tells what a check had to stay under, and how it went', () => {
		expect(drawn('1d100<=60', 'DiceBot', 21)).toEqual({
			...{ ask: '1d100<=60', faces: [[100, 21]], need: 60, out: '21', how: 'success' }
		});
		expect(drawn('1d100<=25', 'DiceBot', 81)).toMatchObject({ out: '81', how: 'failure' });
		const cc = (n: number) => drawn('CC<=50', 'Cthulhu:English', n);
		expect(cc(1)).toMatchObject({ need: 50, out: '1', how: 'critical' });
		expect(cc(100)).toMatchObject({ need: 50, out: '100', how: 'fumble' });
		expect(cc(4)).toMatchObject({ out: '4', how: 'success', word: 'Special' });
		expect(cc(30)).not.toHaveProperty('word');
		expect(drawn('AT+5>=15', 'DungeonsAndDragons5', 12)).toEqual({
			...{ ask: 'AT+5>=15', faces: [[20, 12]], plus: 5, out: '17', how: 'success' }
		});
	});

	it('greys the dice that count for nothing', () => {
		expect(drawn('4d6kh3', 'DiceBot', 6, 1, 3, 5)?.faces).toEqual([
			[6, 6],
			[6, 1, 1],
			[6, 3],
			[6, 5]
		]);
		expect(drawn('2d20kh1+5', 'DiceBot', 20, 7)).toMatchObject({
			...{
				faces: [
					[20, 20],
					[20, 7, 1]
				],
				plus: 5,
				out: '25'
			}
		});
		expect(drawn('AT+5>=15A', 'DungeonsAndDragons5', 5, 12)?.faces).toEqual([
			[20, 5, 1],
			[20, 12]
		]);
		expect(drawn('1d8+3d6dl1', 'DiceBot', 2, 4, 1, 6)?.faces[2]).toEqual([6, 1, 1]);
	});

	it('draws twenty, and counts the rest', () => {
		const forty = drawn('40d6', 'DiceBot', ...Array.from({ length: 40 }, () => 2));
		expect(forty).toMatchObject({ more: 20, out: '80' });
		expect(forty?.faces).toHaveLength(20);
	});
});

describe("Call of Cthulhu's 7th edition", () => {
	/** Tens and units as the engine rolls them: the units first, and a 10 is a 0. */
	const check = (command: string, ...queue: number[]) =>
		roll(command, 'Cthulhu7th', faces(...queue));
	const went = (target: number, face: number) => {
		const { how, word } = check(`CC<=${target}`, face).drawn;
		return word ? read(word) : how;
	};

	it('tells how well a check went', () => {
		expect([50, 51, 25, 26, 10, 11].map((n) => went(50, n))).toEqual([
			...['Regular success', 'failure', 'Hard success', 'Regular success'],
			...['Extreme success', 'Hard success']
		]);
		expect([went(50, 1), went(3, 1)]).toEqual(['critical', 'critical']);
	});

	it('fumbles from 96 where the skill is under 50, and else on 100 alone', () => {
		expect([95, 96, 100].map((n) => went(49, n))).toEqual(['failure', 'fumble', 'fumble']);
		expect([96, 99, 100].map((n) => went(50, n))).toEqual(['failure', 'failure', 'fumble']);
		expect(went(120, 100)).toBe('fumble');
	});

	it('takes the best of bonus dice and the worst of penalty dice', () => {
		const bonus = check('CC1<=50', 5, 6, 2);
		expect(bonus.drawn).toMatchObject({ need: 50, out: '25', how: 'success' });
		expect(bonus.drawn.faces).toEqual([
			[100, 25],
			[100, 65, 1]
		]);
		expect(read(bonus.text)).toBe('(CC1<=50) → {25 | 65}=25 → Hard success');
		expect(check('CC-1<=50', 5, 6, 2).drawn).toMatchObject({ out: '65', how: 'failure' });
	});

	it('rolls in secret, without a target, and all plain dice', () => {
		expect(check('sCC<=50', 30)).toMatchObject({ secret: true, drawn: { ask: 'CC<=50' } });
		expect(check('CC', 30).drawn).toEqual({ ask: 'CC', faces: [[100, 30]], out: '30' });
		expect(check('1d8+1', 4).text).toBe('(1D8+1) → 4[4]+1 → 5');
		expect(() => check('CC9x<=50', 1)).toThrow("isn't dice");
	});

	it('reads a remark after a check, and a half or a fifth as its target', () => {
		expect(check('CC<=50 Spot Hidden', 30).drawn).toMatchObject({ ask: 'CC<=50', out: '30' });
		expect(check('CC1 <= 50', 5, 6, 2).drawn).toMatchObject({ need: 50, out: '25' });
		expect(check('CC<=65/5', 14).drawn).toMatchObject({ ask: 'CC<=13', how: 'failure' });
		expect(() => check('CC<=65/', 1)).toThrow("isn't dice");
	});

	it('refuses a check to be repeated, and never in Japanese', () => {
		expect(() => check('x2 CC<=50', 1, 1)).toThrow("isn't dice");
		expect(read(check('x2 1d6', 3, 4).text)).toContain('#2');
	});
});

describe('Fate dice', () => {
	it('are read under every set of rules, with a skill and in secret', () => {
		for (const rules of ['DiceBot', 'Cthulhu:English', 'DungeonsAndDragons5'] as const) {
			const { text, secret, drawn } = roll('4dF+2', rules, faces(3, 3, 2, 1));
			expect([text, secret]).toEqual(['(4dF+2) → 4dF=1+1+0+-1=1 → +3', false]);
			expect(drawn).toEqual({
				ask: '4dF+2',
				faces: [1, 1, 0, -1].map((f) => ['F', f]),
				plus: 2,
				out: '+3'
			});
		}
		expect(roll('s4df', 'DiceBot', faces(1, 1, 1, 2))).toMatchObject({
			...{ secret: true, drawn: { out: '-3' } }
		});
	});

	it('refuse what is no number of theirs', () => {
		for (const text of ['4dFoo', '200dF', '4dF+HP', '4dF&"x"'])
			expect(() => roll(text, 'DiceBot', () => 2)).toThrow("isn't dice");
	});
});

describe('fairDice', () => {
	it('stays within the die and reaches both ends', () => {
		const seen = new Set(Array.from({ length: 500 }, () => fairDice(6)));
		expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
	});
});

describe('fill', () => {
	it('puts fields in, and names the one that is missing', () => {
		const field = (name: string) => ({ Firearms: '50' })[name];
		expect(fill('CC<={Firearms}', field)).toBe('CC<=50');
		expect(() => fill('CC<={Firearm}', field)).toThrow('No field Firearm.');
		expect(fill('1d20+{Str}', () => '-1')).toBe('1d20-1');
		expect(fill('1d20-{Str}', () => '-1')).toBe('1d20+1');
	});
});

describe('dotCommand', () => {
	it('reads .r, .ra and their hidden forms', () => {
		expect(dotCommand('.r 2d6', 'DiceBot')).toBe('2d6');
		expect(dotCommand('.ra 60', 'DiceBot')).toBe('1D100<=60');
		expect(dotCommand('.ra 60', 'Cthulhu:English')).toBe('CC<=60');
		expect(dotCommand('.ra Spot', 'Cthulhu:English')).toBe('CC<={Spot}');
		expect(dotCommand('.rh 1d6', 'DiceBot')).toBe('s1d6');
		expect(dotCommand('.rah {Spot}', 'DiceBot')).toBe('s1D100<={Spot}');
		expect(dotCommand('1d6', 'DiceBot')).toBe('1d6');
	});
});
