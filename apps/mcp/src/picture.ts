// Pictures as Claude can look at them. Only the site's own are fetched: an address that a player
// typed could be any machine on this person's own network.
import { Refused } from './bridge';

const LOOKS = ['image/webp', 'image/png', 'image/jpeg', 'image/gif'];
const MOST_BYTES = 4_000_000;
const MOST_SVG = 40_000;
const WAIT_MS = 15_000;

type Shown = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

export async function picture(site: string, value: string): Promise<Shown[]> {
	if (!value) throw new Refused('There is no picture there.');
	// A path of this site and nothing that a browser would read as another's, such as //host or /\host.
	if (!/^\/[\w-]/.test(value) || new URL(value, site).origin !== new URL(site).origin)
		throw new Refused('That picture is kept on another site, so it can’t be looked at from here.');
	const gone = new Refused('That picture can’t be fetched.');
	let res: Response;
	try {
		res = await fetch(new URL(value, site), {
			redirect: 'error',
			signal: AbortSignal.timeout(WAIT_MS)
		});
	} catch {
		throw gone;
	}
	const mimeType = (res.headers.get('content-type') ?? '').split(';')[0];
	if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MOST_BYTES) throw gone;
	const bytes = Buffer.from(await res.arrayBuffer());
	if (mimeType === 'image/svg+xml')
		return [{ type: 'text', text: `The picture, as SVG:\n${bytes.toString().slice(0, MOST_SVG)}` }];
	if (!LOOKS.includes(mimeType) || bytes.length > MOST_BYTES) throw gone;
	return [{ type: 'image', data: bytes.toString('base64'), mimeType }];
}
