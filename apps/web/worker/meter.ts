import { DurableObject } from 'cloudflare:workers';
import { CAP, windowStart } from 'engine/cursor';

/**
 * How much Realtime every room has booked ahead, by day: one object for the whole site, since
 * the free allowance is the account's.
 */
export class Meter extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec(
			'CREATE TABLE IF NOT EXISTS day (day TEXT PRIMARY KEY, bytes INTEGER NOT NULL)'
		);
	}

	/** Books `bytes`, or books nothing and says no when they would take the window past CAP. */
	async book(bytes: number): Promise<boolean> {
		const { sql } = this.ctx.storage;
		const now = Date.now();
		sql.exec('DELETE FROM day WHERE day < ?', windowStart(now));
		const { used } = sql
			.exec<{ used: number }>('SELECT coalesce(sum(bytes), 0) AS used FROM day')
			.one();
		if (used + bytes > CAP) return false;
		sql.exec(
			'INSERT INTO day VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET bytes = bytes + excluded.bytes',
			new Date(now).toISOString().slice(0, 10),
			Math.ceil(bytes)
		);
		return true;
	}
}
