// The site's one database: who may sign in, and the lobby's copy of each room. The code makes
// its tables, so nobody runs a migration by hand.

/**
 * Each step runs once, in this order. A step that has ever been deployed never changes: a new
 * column or table is a new step at the end.
 */
export const STEPS: string[][] = [
	[
		// `google` is a hash of Google's number for them.
		'CREATE TABLE person (id TEXT PRIMARY KEY, google TEXT UNIQUE, name TEXT NOT NULL) WITHOUT ROWID',
		// `admin` is a hash of their address, kept only when ADMIN_EMAILS names it.
		'CREATE TABLE session (hash TEXT PRIMARY KEY, person TEXT NOT NULL, admin TEXT, ends INTEGER NOT NULL) WITHOUT ROWID',
		'CREATE INDEX session_ends ON session (ends)',
		'CREATE TABLE room (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL, made INTEGER NOT NULL, played INTEGER, ends INTEGER, gone INTEGER) WITHOUT ROWID',
		'CREATE INDEX room_owner ON room (owner)',
		'CREATE INDEX room_gone ON room (gone) WHERE gone IS NOT NULL',
		'CREATE TABLE member (room TEXT, person TEXT, name TEXT NOT NULL, gm INTEGER NOT NULL, here INTEGER NOT NULL, forgot INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (room, person)) WITHOUT ROWID',
		'CREATE INDEX member_person ON member (person)',
		'CREATE TABLE trial (day TEXT, who TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, who)) WITHOUT ROWID',
		// What each person has sent, to count it.
		'CREATE TABLE picture (person TEXT, name TEXT, bytes INTEGER NOT NULL, PRIMARY KEY (person, name)) WITHOUT ROWID'
	],
	// Nobody comes in without an account any more. `room.ends` was theirs too, and is left unread:
	// without that column, the version before this one couldn't be put back.
	[
		'DROP TABLE trial',
		'DELETE FROM session WHERE person IN (SELECT id FROM person WHERE google IS NULL)',
		'DELETE FROM person WHERE google IS NULL'
	]
];

async function done(db: D1Database): Promise<number> {
	const [, rows] = await db.batch<{ n: number | null }>([
		db.prepare('CREATE TABLE IF NOT EXISTS step (n INTEGER PRIMARY KEY)'),
		db.prepare('SELECT max(n) AS n FROM step')
	]);
	return rows.results[0].n ?? 0;
}

/** Runs the steps this database hasn't had. */
export async function migrate(db: D1Database, steps = STEPS): Promise<void> {
	for (let n = await done(db); n < steps.length; n = await done(db)) {
		const mark = db.prepare('INSERT INTO step (n) VALUES (?)').bind(n + 1);
		try {
			// A batch is all or nothing, and the mark is refused to the second of two at once.
			await db.batch([mark, ...steps[n].map((sql) => db.prepare(sql))]);
		} catch (e) {
			if ((await done(db)) === n) throw e;
		}
	}
}

const ready = new WeakSet<D1Database>();

export async function database(env: Env): Promise<D1Database> {
	// Two first requests both look: one may not wait on a promise that belongs to the other.
	if (!ready.has(env.ACCOUNTS)) {
		await migrate(env.ACCOUNTS);
		ready.add(env.ACCOUNTS);
	}
	return env.ACCOUNTS;
}
