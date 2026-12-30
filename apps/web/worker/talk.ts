// What the page and the room both go by when someone types in the chat.
import type { LogEntry, Struck } from './protocol';
import { GM, type Kind, type Viewer } from './tree';

/** What dice are written of between their signs: 2d6kh1, CC(2) or a {field}, spaces and all. */
const PART = String.raw`(?:\w|\([^()\s]*\)|\{[^{}]*(?:\}|$))+`;
/** A first word that is parts and signs from end to end, or was left at a sign: 2d6+. */
const WRITTEN = new RegExp(
	String.raw`^(?:\d+#)?${PART}(?:(?:[-+*/]-?|[<>=!]{1,2})${PART})*[-+*/<>=]?(?!\S)`
);

/**
 * Whether a line is dice or words: dice when it starts as `.r` does, or when the whole of its
 * first word is written as 2d6, CC<=50 or AT+5 are. Dice that can't be read are refused by the
 * room, never said aloud instead.
 */
export function isDice(text: string): boolean {
	const line = text.trim();
	if (/^\.r/i.test(line)) return true;
	const word = WRITTEN.exec(line)?.[0] ?? '';
	if (!/[\d{]/.test(word) || !/[a-z{]/i.test(word)) return false;
	return /^s?(\d+#)?\d*d[\df]|[\w)}](\+|=?[<>][=>]?)[\d({]/i.test(word);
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
