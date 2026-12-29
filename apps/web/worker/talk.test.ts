import { expect, it } from 'vitest';
import { isDice } from './talk';

it('knows dice by how their first word is written', () => {
	for (const text of [
		...['2d6', 'd20', '2D6+3', 's1d6', '4dF', '4dF+{Skill} for luck', '.r 2d6', '.rah Spot'],
		...['CC<=50', 'CC(2)<=50', 'CC<={Spot}', 'AT+5', 'AT-1>=12', '1d100<=60', '3#1d6']
	])
		expect(isDice(text), text).toBe(true);
});

it('takes everything else for words', () => {
	for (const text of [
		...['hello', 'I open the door', '3 goblins', '10:30', 'at the door', '<3', '+1', 'so... 2d6?'],
		...['room-3', '10+ of them', '{Spot} is my best', 'ready?', 'a=b', '…', 'дa', '你好']
	])
		expect(isDice(text), text).toBe(false);
});
