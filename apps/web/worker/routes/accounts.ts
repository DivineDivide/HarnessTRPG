import { refuse, type Route } from '.';
import { database } from '../database';
import { cleanPerson, endSession, signIn } from '../identity';
import { say } from '../say';
import type { Optional, Site } from '../site';
import { bodyOf, json } from './json';

export const accounts: Route = async (request, env: Env & Optional, { path, who }) => {
	const asked = `${request.method} ${path}`;

	if (asked === 'GET /api/me') {
		const trial = env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY;
		const site: Site = { me: who, google: env.GOOGLE_CLIENT_ID, trial: trial || null };
		return json(site);
	}

	if (asked === 'PATCH /api/me') {
		if (!who) return refuse(say('Sign in first.'), 401);
		const name = cleanPerson((await bodyOf(request)).name);
		if (!name) return refuse(say('A person needs a name.'), 400);
		const db = await database(env);
		await db.prepare('UPDATE person SET name = ? WHERE id = ?').bind(name, who.id).run();
		return json({ name });
	}

	if (asked === 'POST /api/sign-in') {
		const { credential } = await bodyOf(request);
		const cookie = typeof credential === 'string' && (await signIn(credential, env));
		if (!cookie) return refuse(say('Google did not vouch for this sign-in. Try again.'), 401);
		return json({}, { 'Set-Cookie': cookie });
	}

	if (asked === 'POST /api/sign-out')
		return json({}, { 'Set-Cookie': await endSession(request, env) });

	return undefined;
};
