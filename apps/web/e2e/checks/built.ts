// The built site, which is what gets deployed: what it refuses, and how it looks signed in.
// Nobody can sign in to Google here, so people are put straight into its database.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { NO_VISITORS, ok, soon, test as base, wait, type Screen, MILL } from '../lib';
import { built as serve } from '../site';

type How = { cookie?: string; origin?: string | null };
type Ask = How & { method?: string; body?: unknown; headers?: Record<string, string> };

async function talk(url: string, state: string) {
	const headersOf = ({ cookie, origin = url }: How): Record<string, string> => ({
		...(origin && { Origin: origin }),
		...(cookie && { Cookie: cookie })
	});
	const ask = async (path: string, { method = 'GET', body, headers, ...how }: Ask = {}) => {
		const res = await fetch(url + path, {
			method,
			body: typeof body === 'string' ? body : JSON.stringify(body),
			headers: { ...headersOf(how), ...headers }
		});
		const set = res.headers.get('set-cookie') ?? '';
		return { status: res.status, set, body: await res.json().catch(() => null) };
	};
	/** What a socket is told, until it closes. */
	const socket = (path: string, how: How = {}) => {
		const at = url.replace('http', 'ws') + path;
		const ws = new WebSocket(at, { headers: headersOf(how) } as unknown as string[]);
		const s = { got: [] as any[], opened: false, over: false, close: () => ws.close() };
		ws.onopen = () => (s.opened = true);
		ws.onmessage = (e) => s.got.push(JSON.parse(e.data));
		ws.onclose = ws.onerror = () => (s.over = true);
		const until = async (f: () => unknown, what: string) => {
			for (let i = 0; i < 250; i++) {
				if (f()) return;
				await wait(20);
			}
			throw new Error('never: ' + what);
		};
		const send = async (m: object) => {
			const mid = randomBytes(6).toString('hex');
			const answer = () => s.got.find((x) => x.t === 'ack' && x.mid === mid);
			ws.send(JSON.stringify({ mid, ...m }));
			await until(answer, JSON.stringify(m));
			return answer().error;
		};
		return Object.assign(s, { until, send });
	};
	/** The same, from joining until it falls quiet. */
	const quiet = async (path: string, how?: How) => {
		const s = socket(path, how);
		await s.until(() => s.over || s.got.length, 'an answer');
		await wait(150);
		s.close();
		return s;
	};

	const { DatabaseSync } = await import('node:sqlite');
	const dir = `${state}/v3/d1/miniflare-D1DatabaseObject`;
	const db = readdirSync(dir)
		.filter((f) => /^[0-9a-f]+\.sqlite$/.test(f))
		.map((f) => new DatabaseSync(`${dir}/${f}`))
		.find((d) => d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'session'").get())!;
	db.exec('PRAGMA busy_timeout = 3000');
	const sha = (s: string) => createHash('sha256').update(s).digest('hex');
	const person = (name: string, { ends = Date.now() + 3.6e6, admin = '' } = {}) => {
		const id = crypto.randomUUID();
		const key = randomBytes(32).toString('hex');
		db.prepare('INSERT INTO person (id, google, name) VALUES (?, ?, ?)').run(
			id,
			'check ' + id,
			name
		);
		db.prepare('INSERT INTO session (hash, person, admin, ends) VALUES (?, ?, ?, ?)').run(
			sha(key),
			id,
			admin ? sha(admin) : null,
			ends
		);
		return { id, key, cookie: `__Host-session=${key}` };
	};
	return { url, ask, socket, quiet, person, db };
}

const test = base.extend<object, { built: Awaited<ReturnType<typeof talk>> }>({
	built: [
		async ({}, use) => {
			const { url, state, close } = await serve();
			// The site makes its tables when the first cookie is looked up.
			await fetch(`${url}/api/me`, { headers: { Cookie: `__Host-session=${'0'.repeat(64)}` } });
			const site = await talk(url, state);
			await use(site);
			site.db.close();
			await close();
		},
		{ scope: 'worker' }
	]
});
// One built site for both.
test.describe.configure({ mode: 'default' });

test('what the built site refuses', async ({ built }) => {
	const { ask, socket, quiet, person, db } = built;

	// Nobody at all.
	const me = await ask('/api/me');
	ok('no cookie is nobody', me.status === 200 && me.body.me === null, me.body);
	for (const [what, how] of [
		['no cookie', {}],
		['a made-up cookie', { cookie: `__Host-session=${randomBytes(32).toString('hex')}` }],
		['a cookie that asks the database', { cookie: "__Host-session=' OR '1'='1" }]
	] as [string, How][]) {
		ok(`${what} is refused a list`, (await ask('/api/rooms', how)).status === 401);
		ok(
			`${what} is refused a room`,
			(await ask('/api/rooms', { ...how, method: 'POST', body: { system: 'empty' } })).status ===
				401
		);
	}

	// Test accounts, every way one could ask for them.
	for (const path of ['/api/me?as=alice', '/api/me?as=alice&dev=1', '/api/me?DEV=true&as=alice'])
		ok(`${path} is nobody`, (await ask(path)).body.me === null);
	for (const headers of [
		{ 'x-person': 'alice' },
		{ 'x-person': 'alice', 'x-name': 'Alice', 'x-guest': 'no' },
		{ as: 'alice' },
		{ Cookie: 'harness-account=alice; as=alice' },
		{ 'x-forwarded-host': 'localhost:7480' }
	] as Record<string, string>[])
		ok(
			`nor with ${JSON.stringify(headers)}`,
			(await ask('/api/rooms?as=alice', { headers })).status === 401
		);
	ok(
		'?as= makes no room',
		(await ask('/api/rooms?as=alice', { method: 'POST', body: { system: 'empty' } })).status === 401
	);
	const page = await (await fetch(built.url)).text(),
		js = await Promise.all(
			[...page.matchAll(/src="([^"]+\.js)"/g)].map(async ([, src]) =>
				(await fetch(built.url + src)).text()
			)
		);
	ok(
		'the built page has no test accounts',
		js.length > 0 && !js.some((s) => /["'`]erin["'`]/.test(s))
	);
	// Tokens of our own making: the site asks Google for its keys, and none of them is ours.
	const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }),
		b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'),
		now = Math.floor(Date.now() / 1000);
	const claims = {
		iss: 'https://accounts.google.com',
		aud: me.body.google,
		sub: '1',
		exp: now + 3600,
		given_name: 'Eve'
	};
	const token = (more, kid) => {
		const t = `${b64({ alg: 'RS256', kid })}.${b64({ ...claims, ...more })}`;
		return `${t}.${sign('RSA-SHA256', Buffer.from(t), privateKey).toString('base64url')}`;
	};
	const kid = await fetch('https://www.googleapis.com/oauth2/v3/certs')
		.then((r) => r.json())
		.then(
			(k) => k.keys[0].kid,
			() => 'x'
		);
	for (const [what, credential] of [
		['signed by another key', token({}, kid)],
		['for another site', token({ aud: 'another.apps.googleusercontent.com' }, kid)],
		['that has ended', token({ exp: now - 60 }, kid)],
		['nobody signed', `${b64({ alg: 'none' })}.${b64(claims)}.`],
		['that is no token', 'hello'],
		['that is no text', { a: 1 }]
	]) {
		const r = await ask('/api/sign-in', { method: 'POST', body: { credential } });
		ok(`a token ${what} signs nobody in`, r.status === 401 && !r.set, r);
	}

	// People, put into the database by hand.
	const gina = person('Gina'),
		bob = person('Bob'),
		late = person('Late', { ends: 0 }),
		root = person('Root', { admin: 'admin@example.com' }),
		was = person('Was', { admin: 'gone@example.com' });
	ok('a session is somebody', (await ask('/api/me', gina)).body.me?.name === 'Gina');
	ok(
		'and ?as= changes nothing for them',
		(await ask('/api/me?as=alice', gina)).body.me?.id === gina.id
	);
	ok(
		'an expired cookie is refused',
		(await ask('/api/me', late)).body.me === null && (await ask('/api/rooms', late)).status === 401
	);

	// Other sites, whose requests carry the cookie too.
	for (const origin of ['https://evil.example', 'http://localhost:1', 'null', null])
		ok(
			`a change from ${origin ?? 'no site'} is refused`,
			(await ask('/api/rooms', { ...gina, method: 'POST', body: { system: 'empty' }, origin }))
				.status === 403
		);
	// Refused by its size alone, before it is all sent: who hangs up first decides what is heard.
	const big = { ...gina, method: 'POST', body: 'x'.repeat(10_000_001) };
	const size = await ask('/api/rooms', big).then(
		(r) => r.status,
		() => 'hung up'
	);
	ok('more than 10 MB is refused', size !== 200, size);
	const { id } = (await ask('/api/rooms', { ...gina, method: 'POST', body: MILL })).body;
	ok('the site’s own page makes a room', /^[a-z0-9]{8}$/.test(id), id);
	const at = `/api/rooms/${id}/ws`;
	for (const origin of ['https://evil.example', 'http://localhost:1', null]) {
		const s = await quiet(at, { ...gina, origin });
		ok(`a socket from ${origin ?? 'no site'} is refused`, !s.opened && !s.got.length, s.got);
	}
	for (const [what, how, path] of [
		['no cookie', {}, at],
		['a made-up cookie', { cookie: `__Host-session=${'a'.repeat(64)}` }, at],
		['an expired cookie', late, at],
		['?as=alice', {}, `${at}?as=alice`]
	] as [string, How, string][]) {
		const s = await quiet(path, how);
		ok(
			`a socket with ${what} is told to sign in, and nothing else`,
			s.got.length === 1 && s.got[0].t === 'over' && s.got[0].signIn,
			s.got
		);
	}

	// A player who writes to the socket by hand.
	const g = socket(at, gina),
		p = socket(at, bob);
	for (const s of [g, p]) await s.until(() => s.got.some((m) => m.t === 'full'), 'full');
	const full = p.got.find((m) => m.t === 'full').view,
		all = g.got.find((m) => m.t === 'full').view,
		thing = (v, name) => v.things.find((t) => t.name === name);
	const cellar = thing(all, 'The cellar').id,
		cultist = thing(all, 'Cultist').id;
	ok('a player joins as a player', full.me.id === bob.id && !full.me.gm);
	ok('the room was sent no address and no Google number', !/@|check /.test(JSON.stringify(full)));
	for (const m of [
		{ t: 'gm', id: bob.id, gm: true },
		{ t: 'dice', rules: 'DiceBot' },
		{ t: 'discord', link: 'https://x.example' },
		{ t: 'save' },
		{ t: 'export', id: cultist },
		{ t: 'addFile', to: full.room, file: { format: 2, thing: { kind: 'note', name: 'Mine' } } },
		{ t: 'rename', id: full.room, name: 'Mine' },
		{ t: 'rename', id: cellar, name: 'Mine' },
		{ t: 'seen', id: cellar, who: 'all' },
		{ t: 'open', id: cellar, who: 'all' },
		{ t: 'show', id: cultist },
		{ t: 'remove', id: cultist },
		{ t: 'owner', id: cultist, owner: bob.id },
		{ t: 'add', parent: full.room, kind: 'note' },
		{ t: 'handOver', id: bob.id },
		{ t: 'constructor' }
	]) {
		const no = await p.send(m);
		ok(`a player’s ${m.t} is refused`, !!no, no);
	}
	for (const [what, method, body] of [
		['delete', 'DELETE'],
		['rename', 'PATCH', { name: 'Mine' }],
		['take', 'PATCH', { owner: bob.id }]
	] as [string, string, object?][])
		ok(
			`a player can’t ${what} the room`,
			(await ask(`/api/rooms/${id}`, { ...bob, method, body })).status === 403
		);
	ok('and never heard of the cellar', !JSON.stringify(p.got).includes('cellar'));
	ok(
		'the GM’s view is as it was',
		!g.got.some((m) => m.t === 'change' && m.ops.some((o) => o.p[0] === 'things'))
	);

	// Admins, named by the live site only.
	ok('an admin is told so', (await ask('/api/me', root)).body.me.admin === true);
	ok('whoever left the list is none', !(await ask('/api/me', was)).body.me.admin);
	ok(
		'an admin sees every room',
		(await ask('/api/rooms?all', root)).body.some((r) => r.id === id)
	);
	ok('nobody else does', !(await ask('/api/rooms?all', was)).body.length);
	ok(
		'and deletes one',
		(await ask(`/api/rooms/${id}`, { ...root, method: 'DELETE' })).status === 200
	);
	await p.until(() => p.got.some((m) => m.t === 'over'), 'told');
	ok('whose pages are told', true);
	ok(
		'its maker still sees it, struck through',
		(await ask('/api/rooms', gina)).body.find((r) => r.id === id)?.gone === true
	);

	// Twenty rooms.
	const twenty: string[] = [];
	for (let i = 0; i < 20; i++)
		twenty.push(
			(await ask('/api/rooms', { ...bob, method: 'POST', body: { system: 'empty' } })).body.id
		);
	const more = await ask('/api/rooms', { ...bob, method: 'POST', body: { system: 'empty' } });
	ok(
		'the twenty-first room is refused',
		twenty.every(Boolean) &&
			more.status === 400 &&
			more.body.error === 'You have 20 rooms. Delete one first.',
		more
	);

	// Trying a room.
	const go = (how?: Ask) =>
		ask('/api/try', { method: 'POST', body: { token: 'XXXX.DUMMY.TOKEN.XXXX' }, ...how });
	ok('no room to try without the check', (await go({ body: {} })).status === 403);
	ok('nor from another site', (await go({ origin: 'https://evil.example' })).status === 403);
	ok('nor for someone signed in', (await go(bob)).status === 400);
	if (NO_VISITORS)
		test
			.info()
			.annotations.push({ type: 'not run', description: `6 checks of a visitor: ${NO_VISITORS}` });
	else {
		const t = await go();
		const guest = { cookie: t.set.split(';')[0] };
		ok(
			'a visitor gets a room and a cookie for a day',
			t.status === 200 &&
				/HttpOnly; Secure; SameSite=Lax/.test(t.set) &&
				+/Max-Age=(\d+)/.exec(t.set)![1] <= 86400,
			t
		);
		const s = await quiet(`/api/rooms/${t.body.id}/ws`, guest);
		ok('and is its GM', s.got[0]?.t === 'full' && s.got[0].view.me.gm, s.got[0]?.t);
		const other = await quiet(`/api/rooms/${twenty[0]}/ws`, guest);
		ok(
			'but enters no other room',
			other.got.length === 1 && other.got[0].signIn === true,
			other.got
		);
		ok(
			'nor makes one that stays',
			(await ask('/api/rooms', { ...guest, method: 'POST', body: { system: 'empty' } })).status ===
				403
		);
		await go(guest);
		await go(guest);
		const four = await go(guest);
		ok('the fourth in a day is refused', four.status === 429, four);
		ok(
			'no address is stored',
			!/127\.0|::1|localhost/.test(JSON.stringify(db.prepare('SELECT * FROM trial').all())),
			db.prepare('SELECT * FROM trial').all()
		);
	}

	// Signing out.
	const out = await ask('/api/sign-out', { ...gina, method: 'POST' });
	ok('signing out clears the cookie', /Max-Age=0/.test(out.set));
	ok('and the old one opens nothing', (await ask('/api/rooms', gina)).status === 401);
});

test('the built site in a browser', async ({ built, person: visit }) => {
	const { url: BASE, person, db } = built;
	const as = async (name: string, who: { key: string }, screen?: Screen) => {
		const p = await visit(name, screen);
		const cookie = { name: '__Host-session', value: who.key, path: '/', domain: 'localhost' };
		await p.page
			.context()
			.addCookies([{ ...cookie, secure: true, httpOnly: true, sameSite: 'Lax' }]);
		return p;
	};
	const gina = person('Gina'),
		bob = person('Bob'),
		root = person('Root', { admin: 'admin@example.com' });
	const g = await as('gina', gina);
	await g.go(BASE);
	await g.until(`document.querySelector('#me')?.value==='Gina'`, 'her name');
	ok('signed in, the lobby knows her', true);
	await soon('no test accounts', async () => !(await g.has('[role=combobox]#me')));
	await soon(
		'no script of Google’s',
		async () =>
			!(await g.js(
				`performance.getEntriesByType('resource').some(e=>/google|cloudflare/.test(e.name))||!!document.querySelector('iframe')`
			))
	);
	await soon(
		'the page can’t read its cookie',
		async () => !(await g.js('document.cookie')).includes('session')
	);
	await g.type('#me', 'Gina the Bold');
	await wait(300);
	await g.shot('built-lobby');
	await g.click('.book .title|Call of Cthulhu');
	await g.until(`location.pathname.startsWith('/r/')&&!!document.querySelector('.window')`, 'room');
	const path = await g.js('location.pathname');
	await soon(
		'makes and joins a room under her new name',
		async () =>
			/Gina the Bold \(GM\)/.test(await g.js(`document.querySelector('.who').textContent`)),
		() => g.js(`document.querySelector('.who').textContent`)
	);
	await soon(
		'nobody plays as someone else',
		async () => !(await g.has('[aria-label="Play as someone else"]'))
	);
	const v = await visit('visitor');
	await v.go(BASE + path + '?as=alice');
	await v.until(`/Sign in to join this room/.test(document.body.textContent)`, 'asked');
	await v.until(`!!document.querySelector('.google iframe')`, 'google', 8000).catch(() => {});
	await wait(700);
	await v.shot('built-join');
	await soon(
		'a link asks a stranger to sign in, ?as= or not',
		async () => !(await v.has('.room')) && !v.frames.length
	);
	const p = await as('bob', bob, { w: 390, h: 780, mobile: true });
	await p.go(BASE + path);
	await p.until(`!!document.querySelector('.room')`, 'joins');
	ok('with a session the link joins', true);
	// The table's own rules say "a passed check", so a Google number is told by the id after it.
	ok('ids of ours only', !/check [0-9a-f]{8}-|@/.test(p.frames.join('')));

	// His session ends while the room is open: the next connection asks him to sign in.
	db.prepare('UPDATE session SET ends = 0 WHERE person = ?').run(bob.id);
	await p.page.context().setOffline(true);
	await p.js(`dispatchEvent(new Event('online'))`);
	await wait(300);
	await p.page.context().setOffline(false);
	await p.go(BASE + path);
	await p.until(`/Sign in to join this room/.test(document.body.textContent)`, 'signed out');
	ok('an ended session is asked to sign in again', true);
	await p.shot('built-phone-join');
	const r = await as('root', root);
	await r.go(BASE);
	await r.until(`!!document.querySelector('#rooms-show')`, 'tools');
	await r.choose('Show', 'Everyone’s');
	await r.until(
		`/Gina the Bold’s room/.test(document.querySelector('header ul')?.textContent)`,
		'every room'
	);
	ok('an admin sees every room', true);
	await r.shot('built-admin');
	await r.click('[aria-label="More for Call of Cthulhu"]');
	await r.click('header li button|Delete');
	await r.click('header li .btn.main|Delete');
	await g.until(`/This room was deleted/.test(document.body.textContent)`, 'told');
	ok('and deletes one, which its page is told', true);
	await g.shot('built-gone');
	await g.go(BASE);
	await g.until(`!!document.querySelector('header li s')`, 'struck');
	await g.click('header button|Sign out');
	await g.until(`[...document.querySelectorAll('h2')].some(h=>h.textContent==='Sign in')`, 'out');
	ok('signs out', true);
	await g.shot('built-out');
	await g.click('.book');
	await g.until(`!!document.querySelector('main [role=alert]')`);
	await soon('a book asks to sign in first', async () =>
		/Sign in first/.test(await g.js(`document.querySelector('main [role=alert]').textContent`))
	);
});
