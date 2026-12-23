/** An answer about one person, which no browser or proxy may keep. */
export const json = (body: unknown, headers: Record<string, string> = {}) =>
	Response.json(body, { headers: { 'Cache-Control': 'no-store', ...headers } });

/** What a request holds, as far as it is an object: each value is still to be checked. */
export async function bodyOf(request: Request): Promise<Record<string, unknown>> {
	const body = await request.json().catch(() => null);
	return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}
