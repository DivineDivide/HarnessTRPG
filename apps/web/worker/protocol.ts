// What the page and a room say to each other over the room's socket, as JSON.
import type { Field, Kind, Who } from './tree';

/** The BCDice rules a table can roll by, and what the page calls them. */
export const DICE_RULES = {
	DiceBot: 'Plain dice',
	'Cthulhu:English': 'Call of Cthulhu, 6th edition',
	DungeonsAndDragons5: 'Dungeons & Dragons, 5th edition'
} as const;
export type DiceRules = keyof typeof DICE_RULES;

/** A system in the lobby. */
export interface Listed {
	id: string;
	name: string;
	dice: DiceRules;
	/** Its first open scene's picture, when that is one of the site's own. */
	cover: string | null;
	/** Who saved it, and when. The site's own have neither. */
	by?: string;
	at?: number;
}

/** One thing as one person may see it. */
export interface ViewThing {
	id: string;
	kind: Kind;
	name: string;
	/** Its holder, or the room when this person may not see its holder. */
	parent?: string;
	x?: number;
	y?: number;
	/** Whose it is, by its own owner or its holder's. */
	owner?: string;
	picture?: string;
	/** False when only its name and picture may be seen: then it has no fields here. */
	inside: boolean;
	fields: Field[];
	edit: boolean;
	take: boolean;
	use: boolean;
	/** The rest is set only for those who may change it. Unset, its holder's owner has it. */
	ownerSet?: boolean;
	seen?: Who;
	open?: Who;
}

export interface View {
	me: { id: string; gm: boolean };
	gm: string;
	/** Everyone who has joined, in the order they came. */
	people: { id: string; online: boolean }[];
	room: string;
	dice: DiceRules;
	discord: string;
	things: ViewThing[];
}

/** One log line, worded for the person it is sent to. */
export interface LogEntry {
	id: number;
	at: number;
	who: string;
	text: string;
	roll?: boolean;
}

export type ClientMessage =
	| { t: 'add'; parent: string; kind: Kind }
	| { t: 'move'; id: string; to: string; x?: number; y?: number }
	| { t: 'copy'; id: string }
	| { t: 'remove'; id: string }
	| { t: 'rename'; id: string; name: string }
	/** Text as typed: -7 takes seven off a number. Null removes the field. */
	| { t: 'field'; id: string; key: string; value: string | null }
	/** Null leaves it to the holder's owner. */
	| { t: 'owner'; id: string; owner: string | null }
	| { t: 'seen'; id: string; who: Who }
	| { t: 'open'; id: string; who: Who }
	/** Opens a thing's window for everyone who may see it. */
	| { t: 'show'; id: string }
	| { t: 'press'; id: string }
	/** Dice typed by hand; `from` is the thing whose fields it may name. */
	| { t: 'roll'; text: string; from?: string }
	| { t: 'dice'; rules: DiceRules }
	| { t: 'discord'; link: string }
	| { t: 'save' }
	| { t: 'export' };

export type ServerMessage =
	| { t: 'state'; view: View; log: LogEntry[]; full: boolean }
	| { t: 'made'; id: string }
	| { t: 'show'; id: string }
	| { t: 'saved'; name: string }
	| { t: 'file'; name: string; json: string }
	| { t: 'error'; message: string };
