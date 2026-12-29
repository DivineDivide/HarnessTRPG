// What the page and the room both go by when someone types in the chat.
import type { LogEntry, Struck } from './protocol';
import { GM, type Kind, type Viewer } from './tree';

/**
 * Whether a line is dice or words: dice when it starts as `.r` does, or when its first word has a
 * digit or a {field} and is written as 2d6, CC<=50 or AT+5 are. Dice that can't be read are
 * refused by the room, never said aloud instead.
 */
export function isDice(text: string): boolean {
	const [word] = text.trim().split(/\s/, 1);
	if (/^\.r/i.test(word)) return true;
	return /[\d{]/.test(word) && /^s?(\d+#)?\d*d[\df]|[\w)}][<>=+]+[\d({]/i.test(word);
}

/** The lines, with one of them struck, or standing again. */
export const strike = <T extends LogEntry>(log: readonly T[], struck?: Struck): T[] =>
	log.map((l) => {
		if (!struck || l.id !== struck.id) return l;
		const { undone: _, ...line } = l;
		return { ...line, ...(struck.undone && { undone: true }) } as T;
	});

/** Whether this person speaks as it: a character of their own, or for a GM one that no player has. */
export function speaks(
	v: Viewer,
	t: { kind: Kind; owner?: string },
	isGm: (person: string) => boolean
): boolean {
	if (t.kind !== 'character') return false;
	return t.owner === v.id || (v.gm && (!t.owner || t.owner === GM || isGm(t.owner)));
}
