// Each address the Worker answers under /api/, a file per topic. A route answers its own and
// leaves the rest to the next.
import { read, type Words } from '../say';
import type { Account } from '../site';
import { accounts } from './accounts';
import { pictures } from './pictures';
import { rooms } from './rooms';
import { systems } from './systems';
import { trials } from './trials';

export type Route = (
	request: Request,
	env: Env,
	at: { path: string; who: Account | null }
) => Promise<Response | undefined>;

export const refuse = (error: Words, status: number) =>
	Response.json({ error: read(error), said: error }, { status });

export const routes: Route[] = [systems, rooms, pictures, accounts, trials];
