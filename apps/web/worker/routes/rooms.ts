import { refuse, type Route } from '.';
import { CAPS } from '../caps';
import { database } from '../database';
import { claudeKey, TEST_ACCOUNTS, vouched } from '../identity';
import { LIMITS } from '../limits';
import { forget, listRooms, reserve, unreserve } from '../lobby';
import type { ServerMessage } from '../protocol';
import { say, type Words } from '../say';
import type { Account } from '../site';
import { SYSTEMS } from '../systems';
import { bodyOf, json } from './json';

const ROOM = /^\/api\/rooms\/([a-z0-9]{8})(\/ws|\/me)?$/;
/** Test accounts are shared by every check that runs, so their rooms are not counted. */
const MOST = TEST_ACCOUNTS ? Number.MAX_SAFE_INTEGER : CAPS.rooms;

function roomId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	return [...bytes].map((b) => (b % 36).toString(36)).join('');
}

const roomAt = (env: Env, id: string) => env.ROOMS.get(env.ROOMS.idFromName(id));

/** Makes a room from a system's file and lists it. The refusal, or its id. */
export async function make(
	env: Env,
	file: string,
	by: Account,
	ends?: number
): Promise<{ id: string } | { error: Words }> {
	const id = roomId();
	const db = await database(env);
	if (!(await reserve(db, { id, owner: by.id, ends }, MOST)))
		return { error: say('You have {n} rooms. Delete one first.', { n: MOST }) };
	const { error } = await roomAt(env, id)
		.create(file, by, ends)
		.catch((e) => {
			console.error(e);
			return { error: say('Something went wrong.') };
		});
	if (!error) return { id };
	await unreserve(db, id);
	return { error };
}

const AWAY = {
	401: { t: 'over', why: say('Sign in to join this room.'), signIn: true },
	404: { t: 'over', why: say('There is no such room.') },
	key: { t: 'over', why: say('This key opens no room any more. Make a new one in the room.') },
	// Not over: its page asks again by itself, and there may be room by then.
	429: { t: 'error', message: say('This room is full, or open in too many of your tabs.') }
} satisfies Record<number | 'key', ServerMessage>;

/** Said over a socket, since a page can't read why one was refused. */
function turnAway(status: 401 | 404 | 429, why: keyof typeof AWAY = status): Response {
	const [client, server] = Object.values(new WebSocketPair());
	server.accept();
	server.send(JSON.stringify(AWAY[why] satisfies ServerMessage));
	server.close(4000 + status);
	return new Response(null, { status: 101, webSocket: client });
}

async function join(request: Request, env: Env, id: string, who: Account | null) {
	if (request.headers.get('Upgrade') !== 'websocket')
		return refuse(say('Expected a WebSocket.'), 426);
	const key = claudeKey(request);
	if (!who && !key) return turnAway(401);
	const joined = await roomAt(env, id).fetch(await vouched(request, who, key));
	const { status } = joined;
	// One answer for a wrong key and for no room, so that a key can't be used to look for rooms.
	if (key && (status === 401 || status === 404)) return turnAway(status, 'key');
	return status === 401 || status === 404 || status === 429 ? turnAway(status) : joined;
}

export const rooms: Route = async (request, env, { path, who }) => {
	const [, id, part] = ROOM.exec(path) ?? [];
	if (path !== '/api/rooms' && !id) return undefined;
	if (part === '/ws') return join(request, env, id, who);
	if (!who) return refuse(say('Sign in first.'), 401);
	const { method } = request;

	if (id) {
		if (part) {
			if (method !== 'DELETE') return undefined;
			await forget(await database(env), id, who.id);
			await roomAt(env, id).leaves(who.id);
			return json({});
		}
		const room = roomAt(env, id);
		let done: { error?: Words };
		if (method === 'DELETE') done = await room.remove(who.id, !!who.admin);
		else if (method === 'PATCH') {
			const { name, owner } = await bodyOf(request);
			if (typeof owner === 'string') done = await room.handOver(who.id, owner, MOST);
			else done = await room.rename(who.id, name);
		} else return undefined;
		return done.error ? refuse(done.error, 403) : json({});
	}

	if (method === 'GET') {
		const all = !!who.admin && new URL(request.url).searchParams.has('all');
		return json(await listRooms(await database(env), who.id, all));
	}
	if (method !== 'POST') return undefined;
	if (who.guest) return refuse(say('Sign in to make a room that stays.'), 403);
	const { system, file } = await bodyOf(request);
	const name = typeof system === 'string' ? system : '';
	const from =
		file ??
		(Object.hasOwn(SYSTEMS, name)
			? JSON.stringify(SYSTEMS[name])
			: await env.SHELF.get(env.SHELF.idFromName('shelf')).get(name));
	if (typeof from !== 'string') return refuse(say('There is no such system.'), 404);
	if (from.length > LIMITS.row) return refuse(say('That file is too big.'), 413);
	const made = await make(env, from, who);
	return 'error' in made ? refuse(made.error, 400) : json(made);
};
