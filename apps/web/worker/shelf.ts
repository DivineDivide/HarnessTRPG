import { DurableObject } from 'cloudflare:workers';

import { coverOf } from './cover';
import type { Listed } from './protocol';
import type { SystemFile } from './system';

/** The saved systems of the whole site: one object, so a save needs no database to set up. */
export class Shelf extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec(
			'CREATE TABLE IF NOT EXISTS systems (id TEXT PRIMARY KEY, name TEXT NOT NULL, by TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL, dice TEXT NOT NULL, cover TEXT, json TEXT NOT NULL, UNIQUE (by, name))'
		);
	}

	/** Saving again under the same name replaces that person's earlier save. */
	async put(by: { id: string; name: string }, file: SystemFile): Promise<void> {
		this.ctx.storage.sql.exec(
			`INSERT INTO systems (id, name, by, who, at, dice, cover, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (by, name) DO UPDATE SET who = excluded.who, at = excluded.at,
			 dice = excluded.dice, cover = excluded.cover, json = excluded.json`,
			crypto.randomUUID(),
			file.room.name,
			by.id,
			by.name,
			Date.now(),
			file.dice,
			coverOf(file),
			JSON.stringify(file)
		);
	}

	async list(): Promise<Listed[]> {
		return this.ctx.storage.sql
			.exec<Listed & Record<string, SqlStorageValue>>(
				'SELECT id, name, dice, cover, who AS by, at FROM systems ORDER BY at DESC LIMIT 100'
			)
			.toArray();
	}

	async get(id: string): Promise<string | null> {
		const [row] = this.ctx.storage.sql
			.exec<{ json: string }>('SELECT json FROM systems WHERE id = ?', id)
			.toArray();
		return row?.json ?? null;
	}
}
