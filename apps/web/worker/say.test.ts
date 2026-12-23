import { describe, expect, it } from 'vitest';
import { read, say } from './say';

describe('what the room says', () => {
	const line = say('adds {what} to {where}', { what: say('a scene'), where: 'The {mill}' });

	it('reads as English, and leaves people’s own words alone', () => {
		expect(read(line)).toBe('adds a scene to The {mill}');
		expect(read('Shoot: 30')).toBe('Shoot: 30');
	});

	it('reads in another language, each phrase inside it too', () => {
		const words: Record<string, string> = {
			'adds {what} to {where}': 'ajoute {what} dans {where}',
			'a scene': 'une scène'
		};
		expect(read(line, (p) => words[p] ?? p)).toBe('ajoute une scène dans The {mill}');
	});
});
