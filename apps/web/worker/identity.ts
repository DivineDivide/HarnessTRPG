export interface Account {
	id: string;
	name: string;
}

/** A dev account's name. */
const PERSON = /^[a-z][a-z0-9-]{0,19}$/;

/**
 * Who is asking. Until sign-in exists the page says who it is, as ?as=alice, and only
 * `vite dev` believes it: a built Worker knows nobody.
 */
export async function whoAsks(request: Request, _env: Env): Promise<Account | null> {
	const as = import.meta.env.DEV && new URL(request.url).searchParams.get('as');
	return as && PERSON.test(as) ? { id: as, name: as.charAt(0).toUpperCase() + as.slice(1) } : null;
}
