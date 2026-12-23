import { DurableObject } from 'cloudflare:workers';

import type { Listed } from './protocol';

/** The saved systems of the whole site: one object, so a save needs no database to set up. */
export class Shelf extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec(
			'CREATE TABLE IF NOT EXISTS systems (id TEXT PRIMARY KEY, name TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL, UNIQUE (by, name))'
		);
	}

	/** Saving again under the same name replaces that person's earlier save. */
	async put(name: string, by: string, json: string): Promise<void> {
		this.ctx.storage.sql.exec(
			`INSERT INTO systems (id, name, by, at, json) VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT (by, name) DO UPDATE SET at = excluded.at, json = excluded.json`,
			crypto.randomUUID(),
			name,
			by,
			Date.now(),
			json
		);
	}

	async list(): Promise<Listed[]> {
		return this.ctx.storage.sql
			.exec<Listed & Record<string, SqlStorageValue>>(
				// No outside picture: a lobby full of strangers' links would tell them who looks.
				`SELECT id, name, by, at, json ->> '$.dice' AS dice,
				 (SELECT value ->> '$.fields.Picture' FROM json_each(systems.json, '$.room.holds')
				  WHERE value ->> '$.kind' = 'scene' AND value ->> '$.seen' IS NULL
				  AND value ->> '$.fields.Picture' GLOB '/[^/]*' LIMIT 1) AS cover
				 FROM systems ORDER BY at DESC LIMIT 100`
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
