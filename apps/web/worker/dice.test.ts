import { describe, expect, it } from 'vitest';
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
		expect(roll('s1d6', 'DiceBot', faces(3))).toEqual({ text: '(1D6) → 3', secret: true });
		expect(() => roll('hello', 'DiceBot', faces())).toThrow(`"hello" isn't dice`);
		expect(() => roll('CC<=50', 'DiceBot', faces())).toThrow("isn't dice");
		expect(() => roll('1d6'.padEnd(300, '+1'), 'DiceBot', faces(1))).toThrow("isn't dice");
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
