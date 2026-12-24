import { claudeKey, vouched } from '../identity';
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

	/** Sets the room's alarm, as whatever else in it needs one would. */
	async ring(at: number): Promise<void> {
		await this.ctx.storage.setAlarm(at);
	}
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const [, room, what] = new URL(request.url).pathname.replace('/api/rooms', '').split('/');
		const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
		// Answered here, since asking the room would wake it.
		if (what === 'watch') return Response.json(watched.get(room) ?? null);
		const asked = new URL(request.url).searchParams;
		if (what === 'make') {
			const ends = Number(asked.get('ends')) || undefined;
			const by = { id: 'gina', name: 'Gina' };
			return Response.json(await stub.create(await request.text(), by, ends));
		}
		if (what === 'ring') {
			await (stub as unknown as WatchedRoom).ring(Date.now() + 200);
			return new Response();
		}
		const as = asked.get('as') ?? '';
		const who = {
			id: as,
			name: as.charAt(0).toUpperCase() + as.slice(1),
			...(as.startsWith('guest') && { guest: true as const })
		};
		return stub.fetch(await vouched(request, who, claudeKey(request)));
	}
};
