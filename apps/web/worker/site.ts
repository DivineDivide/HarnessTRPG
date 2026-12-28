// What the page and the Worker say to each other over /api/, beside what a room says.

/** Someone the Worker knows. Other people are only ever sent the id and the name. */
export interface Account {
	id: string;
	name: string;
	/** Came to try a room: no account, and no way into any room but those that end by themselves. */
	guest?: true;
	/** Sees and deletes every room. */
	admin?: true;
}

export interface Site {
	me: Account | null;
	/** Which site Google signs people in to. */
	google: string;
	/** Turnstile's public key, or null when rooms can't be tried without signing in. */
	trial: string | null;
}

/** The pictures one person has sent, which only they are told of. */
export interface Pictures {
	/** Largest first. */
	pictures: { name: string; address: string; bytes: number }[];
	/** Of all of them together. */
	bytes: number;
	/** Bytes that each person may keep. */
	most: number;
}

/**
 * A file that the site keeps, wherever a room names one: its folder, and the hash of its bytes, so
 * that it has the same address on every site. Another kind of file is another folder here.
 */
export const KEPT = /(?<![\w.-])\/api\/(pictures\/[0-9a-f]{64}\.(?:webp|png|jpg|gif|svg))/g;

/** What a text names of what the site keeps, each once. */
export const keptIn = (text: string): string[] => [...new Set(text.match(KEPT))];

/** Settings only the live site has. Without them nobody is an admin and no room can be tried. */
export interface Optional {
	/** Addresses, comma separated. */
	ADMIN_EMAILS?: string;
	TURNSTILE_SITE_KEY?: string;
	TURNSTILE_SECRET?: string;
}
