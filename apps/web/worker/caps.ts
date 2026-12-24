// What one stranger can cost the site, in plain numbers.
export const CAPS = {
	/** Letters in a person's name. */
	name: 40,
	/** Days a sign-in lasts. */
	signedIn: 30,
	/** Rooms one person owns, and systems they have saved. */
	rooms: 20,
	systems: 20,
	/** Rooms made without signing in, in a day: on the whole site, and from one address. */
	trials: 30,
	trialsEach: 3,
	/** Bytes of one request, and letters of one message to a room. */
	request: 10_000_000,
	message: 1_000_000,
	/** People a room keeps, its open connections, and those of one person. */
	people: 100,
	sockets: 64,
	socketsEach: 10,
	/** Changes in one draft of a person's Claude, and letters of one that waits for a GM. */
	draft: 1000,
	asking: 200_000,
	/** Messages one connection may send at once, and then in each second. */
	burst: 500,
	perSecond: 20,
	/** Rooms an admin is shown, the latest played first. */
	listed: 500
} as const;

export const DAY = 24 * 60 * 60 * 1000;
