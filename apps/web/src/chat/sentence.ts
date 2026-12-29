import type { Line } from '../../worker/protocol';
import type { Words } from '../../worker/say';
import { t, told } from '../text';

/** Whoever a line is by, in words: the character it was said as, and the person behind it. */
const speaker = ({ who, as }: Pick<Line, 'as'> & { who: Words }) =>
	as ? t('{character} ({who})', { character: told(as), who: told(who) }) : told(who);

/** A line in one sentence, for whoever hears the page instead of seeing it drawn. */
export function sentence(l: Line & { who: Words; undone?: true }): string {
	const by = speaker(l);
	const who = l.to ? t('{who} to {to} only', { who: by, to: told(l.to) }) : by;
	const line = t('{who}: ', { who }) + told(l.text);
	return l.undone ? t('{line} (taken back)', { line }) : line;
}
