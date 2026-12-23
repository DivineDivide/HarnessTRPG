import type { Route } from '.';
import { OURS } from '../systems';

export const systems: Route = async (request, env, { path }) => {
	if (path !== '/api/systems' || request.method !== 'GET') return undefined;
	const saved = await env.SHELF.get(env.SHELF.idFromName('shelf')).list();
	return Response.json([...OURS, ...saved]);
};
