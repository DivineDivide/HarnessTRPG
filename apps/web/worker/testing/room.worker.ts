import { GameRoom } from '../room';

export { Meter } from '../meter';
export { Shelf } from '../shelf';

const watched = new Map<string, { woke: number; rows: number }>();

/** A room that counts, outside itself, how often it was started and what it wrote. */
export class WatchedRoom extends GameRoom {
	constructor(ctx: DurableObjectState, env: Env) {
		const name = ctx.id.name!;
		const seen = watched.get(name) ?? { woke: 0, rows: 0 };
		watched.set(name, seen);
		seen.woke++;
		const { sql } = ctx.storage;
		const exec = sql.exec.bind(sql);
		sql.exec = ((...a: Parameters<typeof exec>) => {
			const cursor = exec(...a);
			// The test runtime keeps a note of each room's name in its storage, too.
			if (!a[0].includes('__miniflare')) seen.rows += cursor.rowsWritten;
			return cursor;
		}) as typeof sql.exec;
		super(ctx, env);
	}
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const [, room, what] = new URL(request.url).pathname.split('/');
		const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
		// Answered here, since asking the room would wake it.
		if (what === 'watch') return Response.json(watched.get(room) ?? null);
		if (what === 'make')
			return Response.json(await stub.create(await request.text(), { id: 'gina', name: 'Gina' }));
		const as = new URL(request.url).searchParams.get('as')!;
		const headers = new Headers(request.headers);
		headers.set('x-person', as);
		headers.set('x-name', encodeURIComponent(as[0].toUpperCase() + as.slice(1)));
		return stub.fetch(new Request(request, { headers }));
	}
};
