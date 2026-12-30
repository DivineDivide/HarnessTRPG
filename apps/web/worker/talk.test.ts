import { expect, it } from 'vitest';
import { isDice } from './talk';

it('knows dice by how their first word is written', () => {
	for (const text of [
		...['2d6', 'd20', '2D6+3', 's1d6', '4dF', '4dF+{Skill} for luck', '.r 2d6', '.rah Spot'],
		...['CC<=50', 'CC(2)<=50', 'CC<={Spot}', 'AT+5', 'AT-1>=12', '1d100<=60', '3#1d6'],
		...['CC<={Fire arms}', '2d6=7', '5+1d8', '(1+2)d6', '1d20+-1', '2d6kh1', '2B6>=4', '2d6/2']
	])
		expect(isDice(text), text).toBe(true);
});

it('takes everything else for words', () => {
	for (const text of [
		...['hello', 'I open the door', '3 goblins', '10:30', 'at the door', '<3', '+1', 'so... 2d6?'],
		...['room-3', '10+ of them', '{Spot} is my best', 'ready?', 'a=b', '…', 'дa', '你好'],
		...['https://www.youtube.com/watch?v=4abc', 'www.d20srd.org/x?a>1', 'd20srd.org', 'me+1@a.org'],
		...['HP=5 now', 'C++11 is old', '1+1 is 2', '2d6, please', '1d6? Really']
	])
		expect(isDice(text), text).toBe(false);
});

it('takes dice that were not finished for dice, so that the room can say so', () => {
	for (const text of ['2d6+', '2d6+ 3', 'CC<={Spot', 'CC<={Fire arms'])
		expect(isDice(text), text).toBe(true);
});
