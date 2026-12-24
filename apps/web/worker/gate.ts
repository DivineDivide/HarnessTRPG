import { CAPS } from './caps';
import { claudeKey, TEST_ACCOUNTS } from './identity';
import { refuse } from './routes';
import { say } from './say';

/**
 * Turns away what no page of this site sends. A browser adds the cookie to other sites' requests
 * too, but it also names the site they come from, and no page can change that.
 */
export function gate(request: Request, scripts = TEST_ACCOUNTS): Response | undefined {
	const from = request.headers.get('Origin');
	const changes =
		!['GET', 'HEAD'].includes(request.method) || request.headers.get('Upgrade') !== null;
	// A script on this computer names no site, and the checks are scripts. Nor does a person's Claude.
	const page = from === new URL(request.url).origin;
	if (changes && !page && !(scripts && from === null) && !claudeKey(request))
		return refuse(say('That came from another site.'), 403);
	const size = request.headers.get('Content-Length') ?? (request.body ? 'unsaid' : 0);
	if (!(Number(size) <= CAPS.request)) return refuse(say('That is too big to send.'), 413);
	return undefined;
}
