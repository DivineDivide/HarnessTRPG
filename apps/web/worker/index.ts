import { gate } from './gate';
import { whoAsks } from './identity';
import { refuse, routes } from './routes';
import { say } from './say';

export { Meter } from './meter';
export { GameRoom } from './room';
export { Shelf } from './shelf';

export default {
	async fetch(request, env): Promise<Response> {
		const refused = gate(request);
		if (refused) return refused;
		const path = new URL(request.url).pathname;
		try {
			const who = await whoAsks(request, env);
			for (const route of routes) {
				const response = await route(request, env, { path, who });
				if (response) return response;
			}
		} catch (e) {
			console.error(e);
			return refuse(say('Something went wrong.'), 500);
		}
		return refuse(say('No such route.'), 404);
	}
} satisfies ExportedHandler<Env>;
