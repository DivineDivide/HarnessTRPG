import 'bcdice/lib/base';
import { BCDice, I18n } from 'bcdice/lib/internal';
import { parseResult } from 'bcdice/lib/result';
import 'bcdice/lib/bcdice/game_system/Cthulhu_English';
import 'bcdice/lib/bcdice/game_system/DiceBot';
import 'bcdice/lib/bcdice/game_system/DungeonsAndDragons5';
import cthulhu from 'bcdice/lib/bcdice/i18n/Cthulhu.en_us.json';
import { cast, tally, type Face, type Rolled as Term } from 'engine/dice';
import { evaluate, FormulaError, parse } from 'engine/formula';
import { came, facesOf, HOW, type Drawn, type How } from './drawn';
import type { DiceRules } from './protocol';
import { TableError } from './limits';
import { say, type Words } from './say';

I18n.$load_translation(JSON.stringify(cthulhu));

/** Gives one die's face, 1 to sides. The room passes fair dice; a test passes the faces it wants. */
export type Roller = (sides: number) => number;

/** Each set of rules: BCDice's class for it, and how it writes a check against a number. */
const RULES: Record<DiceRules, { game: string; check: string }> = {
	DiceBot: { game: 'DiceBot', check: '1D100<=' },
	Cthulhu7th: { game: 'DiceBot', check: 'CC<=' },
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

/** Puts fields where a text names them: CC<={Firearms} becomes CC<=50. */
export function put(text: string, field: (name: string) => string | undefined): string {
	return text.replace(/\{([^{}]*)\}/g, (_, name: string) => {
		const value = field(name.trim());
		if (value === undefined || value === '')
			throw new TableError(say('No field {field}.', { field: name.trim() }));
		return value;
	});
}

/** Dice text with its fields put in. BCDice can't read the 1d20+-1 that a negative one leaves. */
export const fill = (text: string, field: (name: string) => string | undefined): string =>
	put(text, field).replace(/\+-/g, '-').replace(/--/g, '+');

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
	text: Words;
	secret: boolean;
	drawn: Drawn;
}

/** Fate dice, which BCDice reads under none of these rules: the engine rolls them, as in a rule. */
function rollFate(command: string, dice: Roller): Rolled | undefined {
	const [, s, ask] = /^(s?)(.*)$/i.exec(command)!;
	const terms: Term[] = [];
	let v: unknown;
	try {
		v = evaluate(parse(ask), { fields: [], values: {} }, dice, terms);
	} catch (e) {
		if (e instanceof FormulaError) return undefined;
		throw e;
	}
	if (typeof v !== 'number') return undefined;
	const all = terms.flatMap((t) => t.faces);
	const end = came(all, String(v));
	return {
		text: `(${ask}) → ${tally(terms)} → ${end.out}`,
		secret: !!s,
		drawn: { ask, ...facesOf(all), ...end }
	};
}

/** What a target such as 65/5 comes to, rounded down, or NaN. */
function numberOf(text: string): number {
	try {
		return Math.floor(Number(evaluate(parse(text), { fields: [], values: {} })));
	} catch (e) {
		if (e instanceof FormulaError) return NaN;
		throw e;
	}
}

/** How a d100 went against a target by Call of Cthulhu's 7th edition. */
function level(n: number, target: number): Pick<Drawn, 'how' | 'word'> {
	if (n === 1) return { how: 'critical' };
	if (n >= (target < 50 ? 96 : 100)) return { how: 'fumble' };
	if (n > target) return { how: 'failure' };
	const word =
		n <= target / 5
			? say('Extreme success')
			: n <= target / 2
				? say('Hard success')
				: say('Regular success');
	return { how: 'success', word };
}

/**
 * A check of the 7th edition, for which BCDice has no English: CC<=50 or CC<=65/5, with bonus dice
 * as CC1<=50 and penalty dice as CC-1<=50. What follows a space is a remark, as BCDice has it.
 */
function rollCheck(command: string, dice: Roller): Rolled | undefined {
	const m = /^\s*(s?)(CC([+-]?\d)?)(?:\s*<=\s*([\d(][\d()+*/-]*))?(?!\S)/i.exec(command);
	if (!m) return undefined;
	const [, s, cc, given, goal] = m;
	const need = goal === undefined ? undefined : numberOf(goal);
	if (Number.isNaN(need)) return undefined;
	const ask = need === undefined ? cc : `${cc}<=${need}`;
	const extra = Number(given ?? 0);
	const k = extra > 0 ? 'b' : 'p';
	const got = cast(extra ? { k, n: Math.abs(extra) } : { k: 'd', n: 1, sides: 100 }, dice);
	if (!('total' in got)) return undefined;
	const { total, rolled } = got;
	const went = need === undefined ? {} : level(total, need);
	const text = `(${ask}) → ${rolled.shows}`;
	const said = went.word ?? (went.how && say(HOW[went.how]));
	return {
		text: said ? say('{roll} → {went}', { roll: text, went: said }) : text,
		secret: !!s,
		drawn: {
			ask,
			faces: rolled.faces,
			...(need !== undefined && { need }),
			out: String(total),
			...went
		}
	};
}

/**
 * The dice with those that count for nothing marked. BCDice tells only what each came up, so
 * which were kept is worked out from what it was asked, as it repeats it: (4D6KH3).
 */
function marked(asked: string, faces: Face[]): Face[] {
	const terms = [...asked.matchAll(/(\d+)D\d+(?:(KH|KL|DH|DL)(\d+))?/g)].map(([, n, how, k]) => ({
		n: Number(n),
		how,
		k: Number(k)
	}));
	const twice = /^\(A[TR].*([AD])\)$/.exec(asked)?.[1];
	if (twice && faces.length === 2) terms.push({ n: 2, how: twice === 'A' ? 'KH' : 'KL', k: 1 });
	if (terms.reduce((sum, t) => sum + t.n, 0) !== faces.length) return faces;
	const off = new Set<Face>();
	let at = 0;
	for (const { n, how, k } of terms) {
		const own = faces.slice(at, (at += n)).sort((a, b) => a[1] - b[1]);
		if (how === 'KH') own.slice(0, n - k).forEach((f) => off.add(f));
		if (how === 'KL') own.slice(k).forEach((f) => off.add(f));
		if (how === 'DH') own.slice(n - k).forEach((f) => off.add(f));
		if (how === 'DL') own.slice(0, k).forEach((f) => off.add(f));
	}
	return faces.map((f) => (off.has(f) ? [f[0], f[1], 1] : f));
}

type Result = NonNullable<ReturnType<typeof parseResult>>;

/** BCDice writes "(2D6+3) → 7[5,2]+3 → 10": what was asked, how it went, then what it came to. */
function drawn(ask: string, text: string, result: Result): Drawn {
	const [asked, ...parts] = text.split('\n\n')[0].split(' → ');
	const faces = marked(
		asked,
		result.detailedRands.map(({ sides, value }): Face => [sides, value])
	);
	const how = (['critical', 'fumble', 'success', 'failure'] satisfies How[]).find((h) => result[h]);
	const word = how && parts.length > 1 ? parts.pop() : undefined;
	const plain = word?.toLowerCase() === how;
	const working = parts.length > 1 ? parts[0].replace(/^\d+(?!\d*\[)|\d+\[[^\]]*\]/g, '') : '';
	const plus = (/(?:[+-]\d+)+$/.exec(working)?.[0].match(/[+-]\d+/g) ?? []).reduce(
		(sum, n) => sum + Number(n),
		0
	);
	const need = faces.length === 1 && faces[0][0] === 100 ? /<=(\d+)/.exec(asked)?.[1] : undefined;
	// Asked several times over, each has an answer of its own.
	const many = text.split('\n\n').map((one) => one.split(' → ').at(-1));
	const out = many.length > 1 ? many.join(', ') : parts.at(-1);
	return {
		ask,
		...facesOf(faces),
		...(plus && { plus }),
		...(need && { need: Number(need) }),
		...(out && { out }),
		...(how && { how }),
		...(word && !plain && { word })
	};
}

/** Rolls one BCDice command on the room's own dice, answered in English. */
export function roll(command: string, rules: DiceRules, dice: Roller): Rolled {
	const unread = new TableError(
		say('"{text}" isn\'t dice this table\'s rules can read.', { text: command })
	);
	if (command.length > MAX_COMMAND) throw unread;
	if (/[\d)]df(?!\w)/i.test(command)) {
		const fate = rollFate(command, dice);
		if (!fate) throw unread;
		return fate;
	}
	const check = rules === 'Cthulhu7th' && rollCheck(command, dice);
	if (check) return check;
	const game = BCDice.GameSystem[RULES[rules].game].$new(command) as unknown as {
		locale: string;
		randomizer: { $random: Roller };
		$eval(): Parameters<typeof parseResult>[0];
	};
	game.locale = 'en_us';
	game.randomizer.$random = dice;
	const result = parseResult(game.$eval());
	// It answers a repeat of what it can't read, such as x2 CC<=50, in Japanese.
	if (!result || result.text.startsWith('繰り返し')) throw unread;
	const text = result.text.replaceAll(' ＞ ', ' → ');
	const ask = result.secret ? command.slice(1) : command;
	return { text, secret: result.secret, drawn: drawn(ask, text, result) };
}
