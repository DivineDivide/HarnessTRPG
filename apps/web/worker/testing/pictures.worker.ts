import { pictures } from '../routes/pictures';

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const { pathname: path, searchParams } = new URL(request.url);
		if (path === '/kept') return Response.json((await env.PICTURES.list()).objects.length);
		const as = searchParams.get('as');
		const who = as ? { id: as, name: as } : null;
		return (await pictures(request, env, { path, who })) ?? new Response(null, { status: 404 });
	}
};
