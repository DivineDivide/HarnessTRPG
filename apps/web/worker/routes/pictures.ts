import { svgPicture } from 'engine/svg';
import { refuse, type Route } from '.';
import { database } from '../database';
import { say } from '../say';

const PICTURES = '/api/pictures';
const NAME = /^\/api\/pictures\/([0-9a-f]{64}\.(webp|png|jpg|gif|svg))$/;
/** Bytes of one picture. The page sends far less, since it shrinks each first. */
const BIGGEST = 4_000_000;
/** Bytes of all one person's pictures. */
export const EACH_KEEPS = 50_000_000;

const TYPE: Record<string, string> = {
	webp: 'image/webp',
	png: 'image/png',
	jpg: 'image/jpeg',
	gif: 'image/gif',
	svg: 'image/svg+xml'
};

/** What the bytes are, whatever they are said to be; undefined is no picture. */
export function kindOf(bytes: Uint8Array): string | undefined {
	const head = String.fromCharCode(...bytes.subarray(0, 12));
	if (/^RIFF[^]{4}WEBP/.test(head)) return 'webp';
	if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
	if (head.startsWith('\xff\xd8\xff')) return 'jpg';
	if (/^GIF8[79]a/.test(head)) return 'gif';
	try {
		svgPicture(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
		return 'svg';
	} catch {
		return undefined;
	}
}

async function hash(bytes: Uint8Array): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Counts a picture among this person's, once however often they send it; false when it would
 * be more than each may keep. One statement adds up and counts, so two pictures sent at once
 * can't both take the last room.
 */
async function counted(db: D1Database, who: string, name: string, bytes: number): Promise<boolean> {
	const [, kept] = await db.batch([
		db
			.prepare(
				`INSERT OR IGNORE INTO picture SELECT ?1, ?2, ?3
				 WHERE ?3 + (SELECT coalesce(sum(bytes), 0) FROM picture WHERE person = ?1) <= ?4`
			)
			.bind(who, name, bytes, EACH_KEEPS),
		db.prepare('SELECT 1 FROM picture WHERE person = ? AND name = ?').bind(who, name)
	]);
	return kept.results.length > 0;
}

export const pictures: Route = async (request, env, { path, who }) => {
	const asked = NAME.exec(path);
	if (asked && request.method === 'GET') {
		const picture = await env.PICTURES.get(asked[1]);
		if (!picture) return refuse(say('There is no such picture.'), 404);
		return new Response(picture.body, {
			headers: {
				'content-type': TYPE[asked[2]],
				'x-content-type-options': 'nosniff',
				'cache-control': 'public, max-age=31536000, immutable',
				// An SVG opened by its own address is a page of this site, so it may do nothing.
				'content-security-policy':
					"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox"
			}
		});
	}

	if (path !== PICTURES || request.method !== 'POST') return undefined;
	if (!who) return refuse(say('Sign in first.'), 401);
	// Nothing frees what a guest leaves behind.
	if (who.guest) return refuse(say('Sign in to send pictures, or use an address.'), 403);
	const tooBig = () => refuse(say('That picture is too big.'), 413);
	if (Number(request.headers.get('content-length') ?? Infinity) > BIGGEST) return tooBig();
	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.length > BIGGEST) return tooBig();
	const kind = kindOf(bytes);
	if (!kind) return refuse(say('That is not a picture.'), 415);
	const name = `${await hash(bytes)}.${kind}`;
	if (!(await counted(await database(env), who.id, name, bytes.length)))
		return refuse(say('Your pictures are full.'), 413);
	// After the count: a picture whose storing failed is stored when it is sent again.
	if (!(await env.PICTURES.head(name))) await env.PICTURES.put(name, bytes);
	return Response.json({ address: `${PICTURES}/${name}` });
};
