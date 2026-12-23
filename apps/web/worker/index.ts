import { whoAsks } from './identity';
import { refuse, routes } from './routes';
import { say } from './say';

export { Meter } from './meter';
export { GameRoom } from './room';
export { Shelf } from './shelf';

export default {
	async fetch(request, env): Promise<Response> {
		const path = new URL(request.url).pathname;
		if (!import.meta.env.DEV)
			return refuse(say('Rooms open only on a local dev server until sign-in is built.'), 403);
		const who = await whoAsks(request, env);
		for (const route of routes) {
			const response = await route(request, env, { path, who });
			if (response) return response;
		}
		return refuse(say('No such route.'), 404);
	}
} satisfies ExportedHandler<Env>;
