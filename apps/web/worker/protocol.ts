// What the page and a room say to each other over the room's socket, as JSON.
import type { RtcDown } from 'engine/cursor';
import type { Column, Row, Rule } from 'engine/doc';
import type { Op } from 'engine/sync';
import type { Field, Fixed, Tab } from './fields';
import type { Drawn } from './drawn';
import type { Here } from './here';
import type { LiveMessage } from './live';
import type { Does, Would } from './play';
import type { Offer } from './rows';
import type { Words } from './say';
import type { Spot } from './spots';
import type { Template } from './system';
import type { Person } from './table';
import type { handlers } from './topics';
import type { Kind, Who } from './tree';
import { phrases } from './say';

/** The BCDice rules a table can roll by, and what the page calls them. */
export const DICE_RULES = phrases({
	DiceBot: 'Plain dice',
	Cthulhu7th: 'Call of Cthulhu, 7th edition',
	'Cthulhu:English': 'Call of Cthulhu, 6th edition',
	DungeonsAndDragons5: 'Dungeons & Dragons, 5th edition'
});
export type DiceRules = keyof typeof DICE_RULES;

/** What a new thing is called until someone names it. */
export const NEW_THING: Record<Kind, string> = phrases({
	room: 'New room',
	scene: 'New scene',
	character: 'New character',
	move: 'New Move',
	backpack: 'New backpack',
	item: 'New item',
	note: 'New note'
});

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

/** A table's column. How it works is only for those who may change it. */
export type ViewColumn = Column & {
	/** Why its condition can't be told in some row: a phrase. */
	offWhy?: string;
};

/** A rule, for those who may change what it stands on. */
export type ViewRule = Fixed<Rule> & {
	/** Whoever wrote it may not know of what it hears, so it stays silent. Only the GM is told. */
	deaf?: true;
};

export interface ViewRow extends Row {
	/** Set when it follows another table's row: the columns whose cells are that row's. */
	follows?: string[];
	/** Columns whose condition doesn't hold here. */
	off?: string[];
	/** By column, why its formula has no answer: a phrase. */
	why?: Record<string, string>;
	/** By column, why its button would do nothing here. */
	dead?: Record<string, Words>;
}

/** What a table's source offers for a search. */
export interface Offers {
	rows: Offer[];
	/** How many more there are. */
	more: number;
}

export type ViewField = Field & {
	/** What a choice offers this person, wherever its list comes from. */
	options?: readonly string[];
	/** A tree's rows in the order they are drawn, for whoever may read their table. */
	nodes?: { id: string; name: string; parent: string | null }[];
	/** The table's rows that are not on the tree, for those of them who may change the thing. */
	loose?: { id: string; name: string }[];
	/** Hidden by its condition. Only those who may change the thing are sent it at all. */
	off?: true;
	/** Why its formula has no answer: a phrase. */
	why?: string;
	/** Why its condition can't be told, for those who may change it: then it is off. */
	offWhy?: string;
};

/** One thing as one person may see it. */
export interface ViewThing {
	id: string;
	kind: Kind;
	name: string;
	/** Its holder, or the room when this person may not see its holder. */
	parent?: string;
	x?: number;
	y?: number;
	/** How many squares across it stands on a map, when more than one. */
	size?: number;
	/** The group is in this scene, as far as this person knows. */
	group?: true;
	/** It is marked on its scene's map. */
	marked?: true;
	/** This person may move the group to this scene. */
	go?: true;
	/** Whose it is, by its own owner or its holder's. */
	owner?: string;
	picture?: string;
	/** False when only its name and picture may be seen: then it has no fields here. */
	inside: boolean;
	fields: readonly ViewField[];
	tabs?: Fixed<Tab[]>;
	/** Its place on its holder's sheet, for those who may look there. */
	spot?: Fixed<Spot>;
	edit: boolean;
	take: boolean;
	use: boolean;
	/** What a press of a Move does, for whoever may press it. */
	does?: Does;
	/** By button column, what its press does in any row, for whoever may press it. */
	presses?: Record<string, Would[]>;
	/** The rest is set only for those who may change it. Unset, its holder's owner has it. */
	ownerSet?: boolean;
	seen?: Fixed<Who>;
	open?: Fixed<Who>;
	lead?: Fixed<Who>;
}

export interface View {
	me: { id: string; gm: boolean };
	/** Whoever made the room. */
	owner: string;
	/** Everyone who has joined, in the order they came. */
	people: Fixed<Person[]>;
	room: string;
	dice: DiceRules;
	discord: string;
	/** Characters' shapes to start new ones from. Only the GM is sent them. */
	templates?: Fixed<Template[]>;
	/** In order. */
	things: ViewThing[];
}

/** A person's view of the table, and of the others at it. */
export interface RoomView extends View {
	here: Here[];
	/** The windows of theirs in which the others may see their pointer. */
	point: string[];
	/** What waits for this GM, and what this person's own Claude asked for. */
	asks: Ask[];
	/** They have let their Claude in. */
	claude?: true;
}

/** What a player's Claude would change, once a GM agrees. */
export interface Ask {
	id: string;
	/** Whose Claude asks. */
	who: string;
	/** What they asked it for, as it says. */
	asked: string;
	/** What would change, in this reader's words. */
	lines: Words[];
	at: number;
	/** What came of it, for whoever asked. */
	came?: 'applied' | 'refused';
}

/** A line of the log as one person gets it. Without a kind it tells of something done. */
export interface Line {
	/** All of it in words, for whoever draws nothing. */
	text: Words;
	kind?: 'dice' | 'chat';
	roll?: Drawn;
	/** The character it was said as. */
	as?: Words;
	/** The one person it was for. */
	to?: Words;
	/** In place of whoever did it, for a reader who may not know. */
	who?: Words;
}

/** A line that was taken back, or done again, for those who were sent it. */
export interface Struck {
	id: string;
	undone: boolean;
}

/** One log line, worded for the person it is sent to. */
export interface LogEntry extends Line {
	at: number;
	who: Words;
	/** Whoever did it, as an account. Lines from before it was kept have none. */
	by?: string;
	/** To strike it by. A random one, since a number in order would tell of lines kept from someone. */
	id?: string;
	/** It was taken back since. */
	undone?: true;
}

type Handlers = typeof handlers;
/** Each message is what its handler in `topics/` takes, with the handler's name as `t`. */
export type ClientMessage = {
	[T in keyof Handlers]: { t: T } & Parameters<Handlers[T]>[2];
}[keyof Handlers];

/** About a person's Claude, which is no part of the table and so no step to undo. */
export type AboutClaude =
	/** Makes a key in place of the old one, or ends it. */
	| { t: 'claude'; on: boolean }
	/** A GM's answer to what a player's Claude asks. */
	| { t: 'settle'; id: string; apply: boolean }
	/** Takes back what one's own Claude asked, or puts away what came of it. */
	| { t: 'withdraw'; id: string };

/** What a person's Claude sends: it changes the room by a whole draft, never by one message. */
export type FromClaude = { mid: string } & (
	| { t: 'try'; draft: string; list: ClientMessage[] }
	| { t: 'land'; draft: string; list: ClientMessage[]; asked: string }
	| { t: 'withdraw'; id: string }
	/** Takes back the draft that landed under this name. */
	| { t: 'undo'; draft: string }
);

/** What a page sends: a message, and an id of its own by which the room answers it. */
export type Sent = (ClientMessage | AboutClaude | { t: 'undo' } | { t: 'redo' }) & {
	mid: string;
	/** Set when it is sent again after a lost connection, since it may have been done already. */
	again?: true;
};

export type ServerMessage =
	/** On joining, and on coming back. */
	| { t: 'full'; view: RoomView; log: LogEntry[]; online: string[] }
	/** What changed in this person's view since the last message. */
	| { t: 'change'; ops: Op[]; log: LogEntry[]; struck?: Struck }
	/** To its sender, once a message is dealt with and what it changed is sent. */
	| { t: 'ack'; mid: string; error?: Words; at?: number }
	/** To a page that let its person's Claude in: the only time the key is said. */
	| { t: 'key'; key: string }
	/** To a Claude: what its draft would change of its person's view, and a line and reply for each. */
	| { t: 'tried'; mid: string; ops: Op[]; lines: Words[]; replies: (ServerMessage | null)[] }
	/** To a Claude: its draft is in the room, or waits for a GM. */
	| { t: 'landed'; mid: string; waits: boolean }
	| { t: 'online'; online: string[] }
	/** What someone is doing right now, which nobody keeps. */
	| { t: 'live'; by: string; m: LiveMessage }
	/** About this page's connection for pointers. */
	| { t: 'rtc'; m: RtcDown }
	/** `named` came with its name, so nobody is about to type one. `pasted` may be pasted again. */
	| { t: 'made'; id: string; named?: true; pasted?: true }
	/** What a table may add from its source, for the search that asked. */
	| { t: 'offers'; of: string; offers: Offers }
	| { t: 'show'; id: string }
	| { t: 'saved'; name: string }
	| { t: 'file'; name: string; json: string }
	| { t: 'error'; message: Words }
	/** The last thing a page hears: there is no coming back, or not before signing in. */
	| { t: 'over'; why: Words; signIn?: true };
