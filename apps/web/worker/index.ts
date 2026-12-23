import { OURS, SYSTEMS } from './systems';

export { GameRoom } from './room';
export { Shelf } from './shelf';

/** A dev account's name: until sign-in exists, the page says who you are, so only `vite dev` listens. */
const PERSON = /^[a-z][a-z0-9-]{0,19}$/;
const NO_WAY_IN = 'Rooms open only on a local dev server until sign-in is built.';
/** A system's file past this would not fit in a room's save. */
const MAX_FILE = 1_900_000;

const error = (message: string, status: number) => Response.json({ error: message }, { status });

function roomId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	return [...bytes].map((b) => (b % 36).toString(36)).join('');
}

export default {
	async fetch(request, env): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname.startsWith('/api/') && !import.meta.env.DEV) return error(NO_WAY_IN, 403);
		const shelf = env.SHELF.get(env.SHELF.idFromName('shelf'));
		if (url.pathname === '/api/systems' && request.method === 'GET') {
			return Response.json([...OURS, ...(await shelf.list())]);
		}
		if (url.pathname === '/api/rooms' && request.method === 'POST') {
			const text = await request.text();
			if (text.length > MAX_FILE) return error('That file is too big.', 413);
			let body: { as?: string; system?: string; file?: string };
			try {
				body = JSON.parse(text);
			} catch {
				return error('Unreadable request.', 400);
			}
			if (!body.as || !PERSON.test(body.as)) return error('Pick an account.', 400);
			const id = body.system ?? '';
			const file =
				body.file ??
				(Object.hasOwn(SYSTEMS, id) ? JSON.stringify(SYSTEMS[id]) : await shelf.get(id));
			if (!file) return error('There is no such system.', 404);
			const room = roomId();
			const made = await env.ROOMS.get(env.ROOMS.idFromName(room)).create(file, body.as);
			return made.error ? error(made.error, 400) : Response.json({ id: room });
		}
		const socket = /^\/api\/rooms\/([a-z0-9]{8})\/ws$/.exec(url.pathname);
		if (socket) {
			if (request.headers.get('Upgrade') !== 'websocket')
				return error('Expected a WebSocket.', 426);
			const person = url.searchParams.get('as') ?? '';
			if (!PERSON.test(person)) return error('Pick an account.', 400);
			const headers = new Headers(request.headers);
			headers.set('x-person', person);
			return env.ROOMS.get(env.ROOMS.idFromName(socket[1])).fetch(
				new Request(request, { headers })
			);
		}
		return error('No such route.', 404);
	}
} satisfies ExportedHandler<Env>;
