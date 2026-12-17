// The server has no routes yet: every /api/* request is answered here, and nothing else reaches it.
export default {
	fetch(): Response {
		return Response.json({ error: 'No such route' }, { status: 404 });
	}
} satisfies ExportedHandler<Env>;
