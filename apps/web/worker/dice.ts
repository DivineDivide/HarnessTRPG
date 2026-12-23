import 'bcdice/lib/base';
import { BCDice, I18n } from 'bcdice/lib/internal';
import { parseResult } from 'bcdice/lib/result';
import 'bcdice/lib/bcdice/game_system/Cthulhu_English';
import 'bcdice/lib/bcdice/game_system/DiceBot';
import 'bcdice/lib/bcdice/game_system/DungeonsAndDragons5';
import cthulhu from 'bcdice/lib/bcdice/i18n/Cthulhu.en_us.json';
import type { DiceRules } from './protocol';
import { TableError } from './limits';
import { say } from './say';

I18n.$load_translation(JSON.stringify(cthulhu));

/** Gives one die's face, 1 to sides. The room passes fair dice; a test passes the faces it wants. */
export type Roller = (sides: number) => number;

/** Each set of rules: BCDice's class for it, and how it writes a check against a number. */
const RULES: Record<DiceRules, { game: string; check: string }> = {
	DiceBot: { game: 'DiceBot', check: '1D100<=' },
	'Cthulhu:English': { game: 'Cthulhu_English', check: 'CC<=' },
	DungeonsAndDragons5: { game: 'DungeonsAndDragons5', check: '1D100<=' }
};

const MAX_COMMAND = 200;

/** Fair dice from the platform's random source. */
export const fairDice: Roller = (sides) => {
	const limit = Math.floor(0x100000000 / sides) * sides;
	const buf = new Uint32Array(1);
	do crypto.getRandomValues(buf);
	while (buf[0] >= limit);
	return (buf[0] % sides) + 1;
};

/** Puts fields into dice text: CC<={Firearms} becomes CC<=50. */
export function fill(text: string, field: (name: string) => string | undefined): string {
	const filled = text.replace(/\{([^{}]*)\}/g, (_, name: string) => {
		const value = field(name.trim());
		if (value === undefined || value === '')
			throw new TableError(say('No field {field}.', { field: name.trim() }));
		return value;
	});
	// BCDice can't read the 1d20+-1 that a negative field leaves.
	return filled.replace(/\+-/g, '-').replace(/--/g, '+');
}

/**
 * Reads the dot commands people type at a table: .r 2d6 rolls, .ra 60 or .ra Spot checks,
 * and an h (.rh, .rah) keeps the result between the roller and the GM.
 */
export function dotCommand(text: string, rules: DiceRules): string {
	const m = /^\.r(a?)(h?)\s*(.+)$/i.exec(text.trim());
	if (!m) return text.trim();
	const [, check, secret, rest] = m;
	const goal = /^\d+$|^\{.*\}$/.test(rest) ? rest : `{${rest}}`;
	return (secret ? 's' : '') + (check ? RULES[rules].check + goal : rest);
}

export interface Rolled {
	text: string;
	secret: boolean;
}

/** Rolls one BCDice command on the room's own dice, answered in English. */
export function roll(command: string, rules: DiceRules, dice: Roller): Rolled {
	const unread = new TableError(
		say('"{text}" isn\'t dice this table\'s rules can read.', { text: command })
	);
	if (command.length > MAX_COMMAND) throw unread;
	const game = BCDice.GameSystem[RULES[rules].game].$new(command) as unknown as {
		locale: string;
		randomizer: { $random: Roller };
		$eval(): Parameters<typeof parseResult>[0];
	};
	game.locale = 'en_us';
	game.randomizer.$random = dice;
	const result = parseResult(game.$eval());
	if (!result) throw unread;
	return { text: result.text.replaceAll(' ＞ ', ' → '), secret: result.secret };
}
