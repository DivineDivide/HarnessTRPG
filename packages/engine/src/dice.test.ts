import { describe, expect, it } from 'vitest';
import { cast, label, tally, type Term } from './dice';
import { read } from './said';

/** Dice that land on these faces, in turn, and fail the test if asked for more. */
const faces =
	(...f: number[]) =>
	() => {
		if (!f.length) throw new Error('rolled more dice than the test gave');
		return f.shift()!;
	};
const roll = (t: Term, ...f: number[]) => cast(t, faces(...f));

describe('cast', () => {
	it('adds NdM, showing each face, and one die as its face alone', () => {
		expect(roll({ k: 'd', n: 2, sides: 6 }, 3, 4)).toEqual({
			total: 7,
			rolled: {
				...{ dice: '2d6', shows: '3+4=7', total: 7 },
				faces: [
					[6, 3],
					[6, 4]
				]
			}
		});
		expect(roll({ k: 'd', n: 1, sides: 20 }, 13)).toEqual({
			total: 13,
			rolled: { dice: '1d20', shows: '13', total: 13, faces: [[20, 13]] }
		});
	});

	it('rolls Fate dice, whose faces are minus, blank and plus', () => {
		expect(roll({ k: 'df', n: 4 }, 1, 2, 3, 3)).toEqual({
			total: 1,
			rolled: {
				...{ dice: '4dF', shows: '-1+0+1+1=1', total: 1 },
				faces: [-1, 0, 1, 1].map((f) => ['F', f])
			}
		});
	});

	it('keeps and drops the highest or lowest, as {kept | dropped}', () => {
		const shows = (how: Term['how'], keep: number | undefined, ...f: number[]) => {
			const r = roll({ k: 'd', n: f.length, sides: 6, how, keep }, ...f);
			return 'p' in r ? read(r) : r.rolled.shows;
		};
		expect(shows('kh', 3, 1, 6, 3, 4)).toBe('{6 4 3 | 1}=13');
		expect(shows('dl', 1, 1, 6, 3, 4)).toBe('{6 4 3 | 1}=13');
		expect(shows('kl', undefined, 5, 2)).toBe('{2 | 5}=2');
		expect(shows('dh', 1, 2, 5, 6)).toBe('{2 5 | 6}=7');
		expect(shows('kh', 5, 3, 4)).toBe('4+3=7');
	});

	it('holds each die to min and max', () => {
		expect(roll({ k: 'd', n: 3, sides: 20, min: 10 }, 2, 15, 10)).toMatchObject({ total: 35 });
		expect(roll({ k: 'd', n: 2, sides: 6, max: 4 }, 6, 1)).toMatchObject({
			rolled: { shows: '4+1=5' }
		});
	});

	it("rolls CoC's bonus and penalty tens dice over one units die, 00 and 0 being 100", () => {
		expect(roll({ k: 'b', n: 2 }, 2, 7, 1, 10)).toEqual({
			total: 2,
			rolled: {
				...{ dice: 'b2', shows: '{2 | 12 72}=2', total: 2 },
				faces: [
					[100, 2],
					[100, 12, 1],
					[100, 72, 1]
				]
			}
		});
		expect(roll({ k: 'p', n: 1 }, 10, 10, 5)).toMatchObject({ total: 100 });
		expect(roll({ k: 'b', n: 1 }, 10, 10, 3)).toMatchObject({ total: 30 });
	});

	it('counts WoD successes, adding a die for each that reaches again', () => {
		expect(roll({ k: 'a', n: 5, again: 8 }, 9, 2, 10, 4, 1, 3, 8, 5)).toEqual({
			total: 3,
			rolled: {
				...{ dice: '5a8', shows: '{<9*> 2 <10*> 4 1},{3 <8*>},{5}=3', total: 3 },
				faces: [9, 2, 10, 4, 1, 3, 8, 5].map((f) => (f < 8 ? [10, f, 1] : [10, f]))
			}
		});
		expect(roll({ k: 'a', n: 3, again: 0, sides: 6, at: 4 }, 4, 5, 1)).toMatchObject({
			total: 2,
			rolled: { dice: '3a0m6k4', shows: '{4* 5* 1}=2' }
		});
	});

	it("rolls Double Cross's criticals on, 10 a round, then the last round's highest", () => {
		expect(roll({ k: 'c', n: 4, crit: 7 }, 7, 2, 9, 3, 8, 1, 4)).toEqual({
			total: 24,
			rolled: {
				...{ dice: '4c7', shows: '{<7> 2 <9> 3},{<8> 1},{4}=24', total: 24 },
				faces: [7, 2, 9, 3, 8, 1, 4].map((f) => [10, f])
			}
		});
	});

	it('says why a term cannot be rolled', () => {
		const why = (t: Parameters<typeof roll>[0]) => {
			const r = roll(t);
			return 'p' in r ? read(r) : r;
		};
		expect(why({ k: 'd', n: 0, sides: 6 })).toBe('0d6 is too many dice or faces');
		expect(why({ k: 'd', n: 101, sides: 6 })).toBe('101d6 is too many dice or faces');
		expect(why({ k: 'd', n: 1, sides: 1001 })).toBe('1d1001 is too many dice or faces');
		expect(why({ k: 'd', n: 1.5, sides: 6 })).toBe('1.5d6 needs whole numbers');
		expect(why({ k: 'a', n: 5, again: 1 })).toMatch(/^5a1: after a goes 0/);
		expect(why({ k: 'c', n: 4, crit: 1 })).toMatch(/^4c1: after c goes 2/);
	});
});

describe('label', () => {
	it('writes a term with its numbers worked out', () => {
		expect(label({ k: 'd', n: 3, sides: 6, how: 'kh', keep: 2 })).toBe('3d6kh2');
		expect(label({ k: 'd', n: 2, sides: 20, how: 'kl' })).toBe('2d20kl1');
		expect(label({ k: 'd', n: 1, sides: 20, min: 10 })).toBe('1d20min10');
		expect(label({ k: 'p', n: 1 })).toBe('p1');
		expect(label({ k: 'c', n: 4, crit: 7, sides: 8 })).toBe('4c7m8');
	});
});

describe('tally', () => {
	it('joins terms, and a term rolled again straight after with commas', () => {
		const r = (dice: string, shows: string) => ({ dice, shows });
		expect(tally([r('1d6', '4'), r('1d6', '2'), r('2d6', '3+4=7'), r('1d6', '5')])).toBe(
			'1d6=4, 2; 2d6=3+4=7; 1d6=5'
		);
		expect(tally([])).toBe('');
	});
});
