import { describe, expect, it } from 'vitest';
import { read, say } from '../../worker/say';
import chat from './chat';
import fields from './fields';
import files from './files';
import formulas from './formulas';
import zh from './index';
import lobby from './lobby';
import log from './log';
import room from './room';
import { scan } from './scan';

const { phrases, unknown, bare, once } = scan();
/** All begin small, unlike a name in an example. */
const slots = (phrase: string) => [...phrase.matchAll(/\{([a-z]\w*)\}/g)].map((m) => m[1]).sort();

/** Calls whose words come from a list that `phrases` marks, or that are translated already. */
const LISTED = [
	/^(KIND_LABEL|KIND_NAME|KIND_WORD|NEW|NEW_THING|DICE_RULES|WHY|KINDS|HOW)\[/,
	/^COLUMN_NAME\(/,
	/^(name|label|look\.name|c\.name|icon\.name|ready|top)$/,
	// The room's own words of why something is off, which `told` could read as well.
	/^(field\.why|field\.offWhy|column\.offWhy|c\.offWhy)$/,
	// What a rule's refusal is made with.
	/^p$/
];

describe('Chinese', () => {
	it('has every phrase that the site says', () => {
		const missing = [...phrases].filter(([p]) => !Object.hasOwn(zh, p));
		expect(missing.map(([p, at]) => `${at} ${p}`)).toEqual([]);
	});

	it('has no phrase that nothing says any more, and none twice', () => {
		expect(Object.keys(zh).filter((p) => !phrases.has(p))).toEqual([]);
		const all = [lobby, room, chat, fields, log, formulas, files].flatMap((x) => Object.keys(x));
		expect(all.filter((p, i) => all.indexOf(p) !== i)).toEqual([]);
	});

	it('fills the same slots as the English', () => {
		const differ = Object.entries(zh).filter(([en, x]) => `${slots(en)}` !== `${slots(x)}`);
		expect(differ).toEqual([]);
	});

	it('calls an agent an agent, whoever makes it', () => {
		const named = [...Object.entries(zh).flat(), ...phrases.keys()].filter((p) =>
			/claude/i.test(p)
		);
		expect(named).toEqual([]);
	});

	it('says every phrase in a way that this test can find', () => {
		const odd = [...unknown].filter(([code]) => !LISTED.some((x) => x.test(code)));
		expect(odd).toEqual([]);
	});

	it('puts no text on a screen that has no phrase', () => {
		expect(bare).toEqual([]);
	});

	it('reads no phrase only once, which would keep the language it was read in', () => {
		expect(once).toEqual([]);
	});

	it('reads one line of the log in either language, with what is said inside it', () => {
		const line = say('{thing}: {text}', {
			thing: 'Bob',
			text: say('the rule on {field} failed. {why}', {
				field: 'HP',
				why: say('It divides by zero.')
			})
		});
		const kept = JSON.parse(JSON.stringify(line));
		expect(read(kept)).toBe('Bob: the rule on HP failed. It divides by zero.');
		expect(read(kept, (p) => zh[p])).toBe('Bob：HP 的規則失敗了。除以零。');
	});

	it('leaves a name as it is, even one that is also a phrase', () => {
		const line = say('removes {thing}', { thing: 'Table' });
		expect(read(line, (p) => zh[p])).toBe('移除 Table');
	});
});
