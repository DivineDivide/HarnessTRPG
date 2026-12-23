import { refuse, type Route } from '.';
import { DAY } from '../caps';
import { database } from '../database';
import { startSession } from '../identity';
import { say } from '../say';
import type { Account, Optional } from '../site';
import { SYSTEMS } from '../systems';
import { book, vouched } from '../trial';
import { bodyOf, json } from './json';
import { make } from './rooms';

const SAMPLE = 'mill-creek';

/** A guest's row goes once their last session has, and with it the last trace of them. */
async function guest(db: D1Database): Promise<Account> {
	const id = crypto.randomUUID();
	await db.batch([
		db
			.prepare(
				`DELETE FROM person WHERE google IS NULL
				 AND id NOT IN (SELECT person FROM session WHERE ends > ?)`
			)
			.bind(Date.now()),
		db.prepare("INSERT INTO person (id, name) VALUES (?, 'Guest')").bind(id)
	]);
	return { id, name: 'Guest', guest: true };
}

/** Makes a room for someone with no account, and a session that lasts as long as the room. */
export const trials: Route = async (request, env: Env & Optional, { path, who }) => {
	if (path !== '/api/try' || request.method !== 'POST') return undefined;
	const { TURNSTILE_SECRET: secret, TURNSTILE_SITE_KEY: open } = env;
	if (!secret || !open) return refuse(say('Rooms can’t be tried here without signing in.'), 404);
	if (who && !who.guest) return refuse(say('You are signed in: make a room of your own.'), 400);
	if (!(await vouched((await bodyOf(request)).token, secret)))
		return refuse(say('The check that you are a person did not pass. Try again.'), 403);
	const db = await database(env);
	const full = await book(db, request.headers.get('CF-Connecting-IP') ?? '', secret);
	if (full) return refuse(full, 429);
	const by = who ?? (await guest(db));
	const ends = Date.now() + DAY;
	const made = await make(env, JSON.stringify(SYSTEMS[SAMPLE]), by, ends);
	if ('error' in made) return refuse(made.error, 400);
	return json(made, { 'Set-Cookie': await startSession(env, by.id, ends) });
};
