import { refuse, type Route } from '.';
import { LIMITS } from '../limits';
import type { ServerMessage } from '../protocol';
import { say } from '../say';
import { SYSTEMS } from '../systems';

const SOCKET = /^\/api\/rooms\/([a-z0-9]{8})\/ws$/;

function roomId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	return [...bytes].map((b) => (b % 36).toString(36)).join('');
}

/** Said over a socket, since a page can't read why one was refused. */
function noRoom(): Response {
	const [client, server] = Object.values(new WebSocketPair());
	server.accept();
	const m: ServerMessage = { t: 'error', message: say('There is no such room.') };
	server.send(JSON.stringify(m));
	server.close(4404, 'no such room');
	return new Response(null, { status: 101, webSocket: client });
}

export const rooms: Route = async (request, env, { path, who }) => {
	const socket = SOCKET.exec(path);
	if (path !== '/api/rooms' && !socket) return undefined;
	if (!who) return refuse(say('Pick an account.'), 401);

	if (socket) {
		if (request.headers.get('Upgrade') !== 'websocket')
			return refuse(say('Expected a WebSocket.'), 426);
		const headers = new Headers(request.headers);
		headers.set('x-person', who.id);
		// A header holds plain letters only, and names come in every script.
		headers.set('x-name', encodeURIComponent(who.name));
		const room = env.ROOMS.get(env.ROOMS.idFromName(socket[1]));
		const joined = await room.fetch(new Request(request, { headers }));
		return joined.status === 404 ? noRoom() : joined;
	}

	if (request.method !== 'POST') return undefined;
	const text = await request.text();
	if (text.length > LIMITS.row) return refuse(say('That file is too big.'), 413);
	let body: { system?: string; file?: string };
	try {
		body = JSON.parse(text);
	} catch {
		return refuse(say('Unreadable request.'), 400);
	}
	const id = body.system ?? '';
	const file =
		body.file ??
		(Object.hasOwn(SYSTEMS, id)
			? JSON.stringify(SYSTEMS[id])
			: await env.SHELF.get(env.SHELF.idFromName('shelf')).get(id));
	if (!file) return refuse(say('There is no such system.'), 404);
	const room = roomId();
	const made = await env.ROOMS.get(env.ROOMS.idFromName(room)).create(file, who);
	return made.error ? refuse(made.error, 400) : Response.json({ id: room });
};
