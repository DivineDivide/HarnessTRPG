import { BASE, make, ok, soon, test, wait } from '../lib';

test('the lobby: rooms found, shared, handed over and deleted', async ({ person }) => {
	const ask = async (as, path, method = 'GET', body?: object, headers = {}) => {
		const r = await fetch(`${BASE}${path}${path.includes('?') ? '&' : '?'}as=${as}`, {
			method,
			headers,
			...(body && { body: JSON.stringify(body) })
		});
		return { status: r.status, body: await r.json().catch(() => null) };
	};
	const RUN = Date.now().toString(36).slice(-5),
		named = (n) => `${n} ${RUN}`;
	const file = (name) => ({
		file: JSON.stringify({ format: 1, dice: 'DiceBot', room: { kind: 'room', name: named(name) } })
	});
	const row = (name) =>
		`[...document.querySelectorAll('header li')].find(l=>l.querySelector('.names')?.textContent===${JSON.stringify(named(name))})`;
	const text = (name) => `(${row(name)}?.textContent.replace(/\\s+/g,' ').trim()??'')`;
	const names = `[...document.querySelectorAll('header li .names')].map(x=>x.textContent)`;

	// Rooms: Dave makes three, Erin joins one.
	const mill = await make('dave', { system: 'mill-creek' }),
		ash = await make('dave', file('Ashen')),
		dusk = await make('dave', file('Dusk'));
	await make('dave', file('Cove'));
	await ask('dave', `/api/rooms/${mill}`, 'PATCH', { name: named('Mill') });
	const dave = await person('dave'),
		erin = await person('erin'),
		list = await person('list'),
		hers = await person('hers');
	const lobby = async (p, as) => {
		await p.go(BASE);
		await p.until(`!!document.querySelector('#me')`);
		await p.choose('You are', as);
	};
	await lobby(list, 'Dave');
	await list.until(`!!${row('Cove')}`, 'the list');
	await soon(
		'the lobby says who this is',
		async () => (await list.picked('You are')) === 'Dave',
		() => list.picked('You are')
	);
	await soon(
		'the lobby lists the rooms someone made',
		async () => (await list.js(names)).length >= 4
	);
	await soon(
		'and says one was never played',
		async () => /Not played yet/.test(await list.js(text('Cove'))),
		() => list.js(text('Cove'))
	);
	await lobby(hers, 'Erin');
	await wait(200);
	ok('nobody else sees them', !(await hers.js(`!!${row('Mill')}`)));
	await dave.go(`${BASE}/r/${mill}?as=dave`);
	await erin.go(`${BASE}/r/${mill}?as=erin`);
	for (const p of [dave, erin]) await p.until(`!!document.querySelector('.window')`);
	const again = async (p) => p.js(`document.dispatchEvent(new Event('visibilitychange'))`);
	const until = async (p, x, what) => {
		for (let i = 0; i < 40; i++) {
			await again(p);
			await wait(120);
			if (await p.js(x)) return true;
		}
		throw new Error(`${p.name}: never: ${what}`);
	};
	await until(list, `/Here now: Dave, Erin/.test(${text('Mill')})`, 'both here');
	ok('the lobby says who is in a room now', true);
	await until(hers, `/Here now: Dave, Erin · Dave’s room/.test(${text('Mill')})`, 'joined');
	ok('a joined room is listed for whoever joined it', true);
	await list.shot('lobby');
	await hers.shot('lobby-player');
	ok(
		'the lobby is sent names, not ids of others',
		!/"(dave|erin)"/.test(JSON.stringify((await ask('erin', '/api/rooms')).body))
	);

	// Sharing: Erin becomes a GM and sees what the GM sees; then a player again.
	const sees = `[...document.querySelectorAll('.tree .thing')].some(x=>x.textContent.trim()==='The cellar')`;
	ok('a player doesn’t see the cellar', !(await erin.js(sees)));
	ok('nor was it sent', !erin.frames.some((f) => f.includes('cellar')));
	await dave.click('.tree .thing');
	await dave.until(
		`[...document.querySelectorAll('.side h3')].some(h=>h.textContent.trim()==='People')`,
		'people'
	);
	await dave.choose('Erin', 'GM');
	await erin.until(sees, 'the cellar');
	ok('a second GM sees what the GM sees', true);
	await dave.shot('people');
	await until(hers, `[...${row('Mill')}.querySelectorAll('button')].length>0`, 'row');
	await hers.click(`[aria-label="More for ${named('Mill')}"]`);
	await soon(
		'a second GM may name a room but not delete it',
		async () =>
			(
				await hers.js(
					`[...${row('Mill')}.querySelectorAll('.buttons button')].map(x=>x.textContent)`
				)
			).join() === 'Copy invite link,Rename,Forget'
	);
	await hers.click(`[aria-label="More for ${named('Mill')}"]`);
	ok('nor by hand', (await ask('erin', `/api/rooms/${mill}`, 'DELETE')).status === 403);
	ok(
		'nor hand it over',
		(await ask('erin', `/api/rooms/${mill}`, 'PATCH', { owner: 'erin' })).status === 403
	);
	await dave.choose('Erin', 'Player');
	await erin.until(`!${sees}`, 'no cellar');
	ok('and a player again doesn’t', true);

	// Handing over.
	await dave.choose('Erin', 'Owner');
	await dave.until(
		`/Hand the room to Erin/.test(document.querySelector('.ask')?.textContent)`,
		'asks'
	);
	ok('handing over asks first', true);
	await dave.shot('hand-over');
	await dave.click('.ask button|Hand it over');
	await erin.until(sees, 'hers');
	await erin.click('.tree .thing');
	await erin.until(
		`[...document.querySelectorAll('.side li label')].some(l=>l.textContent==='Erin (owner)')`,
		'owner'
	);
	ok('the new owner has the room', true);
	ok(
		'the old one stays a GM and can’t delete it',
		(await dave.js(sees)) && (await ask('dave', `/api/rooms/${mill}`, 'DELETE')).status === 403
	);

	// Finding: search, sort, and mine or shared.
	await until(list, `/Erin’s room/.test(${text('Mill')})`, 'shared');
	const only = async () =>
		(await list.js(names)).filter((n) => n.endsWith(RUN)).map((n) => n.split(' ')[0]);
	await list.choose('Sort by', 'Name');
	await soon(
		'sorts by name',
		async () => (await only()).join() === 'Ashen,Cove,Dusk,Mill',
		() => only()
	);
	await list.choose('Sort by', 'Newest');
	await soon(
		'sorts by newest',
		async () => (await only()).join() === 'Cove,Dusk,Ashen,Mill',
		() => only()
	);
	await list.choose('Sort by', 'Last played');
	await soon(
		'puts a room someone is in first',
		async () => (await only())[0] === 'Mill',
		() => only()
	);
	await list.choose('Show', 'Mine');
	await soon(
		'shows only mine',
		async () => !(await only()).includes('Mill') && (await only()).length === 3,
		() => only()
	);
	await list.choose('Show', 'Shared with me');
	await soon(
		'or only what is shared',
		async () => (await only()).join() === 'Mill',
		() => only()
	);
	await list.choose('Show', 'All');
	await list.click('[aria-label="Search rooms"]');
	await list.write(`dUsk ${RUN}`);
	await wait(80);
	await soon(
		'finds a room by its name',
		async () => (await list.js(names)).join() === named('Dusk'),
		() => list.js(names)
	);
	await list.click('[aria-label="Search rooms"]', 3);
	await list.key('Backspace');
	await wait(80);

	// Naming.
	const more = async (p, name, button) => {
		await p.click(`[aria-label="More for ${named(name)}"]`);
		await p.click(`header li button|${button}`);
	};
	await more(list, 'Cove', 'Rename');
	await list.shot('rename');
	await list.js(`document.querySelector('header form input').select()`);
	await list.write(named('Bay'));
	await list.key('Enter');
	await list.until(`!!${row('Bay')}`, 'renamed');
	await soon('a room is renamed from the lobby', async () => !(await list.js(`!!${row('Cove')}`)));

	// Deleting: asks, tells the open pages, and strikes it through for others.
	const guest = await person('ash');
	await guest.go(`${BASE}/r/${ash}?as=erin`);
	await guest.until(`!!document.querySelector('.room')`);
	await until(hers, `!!${row('Ashen')}`, 'joined');
	await more(list, 'Ashen', 'Delete');
	await wait(60);
	await soon(
		'deleting asks first',
		async () => (await list.js(`document.activeElement.textContent`)) === 'Keep',
		() => list.js(`document.activeElement.textContent`)
	);
	await list.shot('delete');
	await list.click('header li button|Keep');
	await soon('and can be let be', () => list.js(`!!${row('Ashen')}`));
	await more(list, 'Ashen', 'Delete');
	await list.click('header li .btn.main|Delete');
	await list.until(`!${row('Ashen')}`, 'gone');
	await guest.until(
		`/Dave deleted this room/.test(document.querySelector('h1')?.textContent)`,
		'told'
	);
	ok('its open page is told', true);
	await guest.shot('deleted');
	await until(hers, `!!${row('Ashen')}?.querySelector('s')`, 'struck');
	ok('others see it struck through', true);
	await hers.shot('struck');
	const late = await person('late');
	await late.go(`${BASE}/r/${ash}?as=erin`);
	await late.until(`/no such room/.test(document.body.textContent)`, 'no room');
	ok('and its link opens nothing', true);
	await more(hers, 'Ashen', 'Forget');
	await hers.until(`!${row('Ashen')}`, 'forgotten');
	ok('until they forget it', true);

	// Forgetting a room that is still there.
	await more(list, 'Mill', 'Forget');
	await list.until(`!${row('Mill')}`, 'forgotten');
	await dave.go(`${BASE}/r/${mill}?as=dave`);
	await until(list, `!!${row('Mill')}`, 'back');
	ok('a forgotten room comes back when it is opened', true);

	// Nobody without an account. (`Signed out` is how a test tab goes by its cookie, of which it has none.)
	await list.choose('You are', 'Signed out');
	await list.until(
		`[...document.querySelectorAll('h2')].some(h=>h.textContent==='Sign in')`,
		'sign-in'
	);
	await soon(
		'signed out, the lobby shows the way in and no rooms',
		async () => (await list.js(names)).length === 0
	);
	await soon(
		'Google’s script is only there',
		async () =>
			(await list.js(`!!document.querySelector('script[src^="https://accounts.google.com"]')`)) &&
			!(await hers.js(`!!document.querySelector('script[src^="https://accounts.google.com"]')`)) &&
			!(await dave.js(
				`performance.getEntriesByType('resource').some(e=>/google|cloudflare/.test(e.name))`
			))
	);
	await list.shot('sign-in');
	const { trial } = await (await fetch(`${BASE}/api/me`)).json();
	await soon(
		'a room can be tried only where Turnstile is set up',
		async () => (await list.has('button|Try a room')) === !!trial
	);
	ok('no session, no rooms', (await fetch(`${BASE}/api/rooms`)).status === 401);
	ok(
		'another site can’t change anything',
		(
			await ask('dave', `/api/rooms/${dusk}`, 'DELETE', undefined, {
				Origin: 'http://evil.example'
			})
		).status === 403
	);

	// A browser that keeps nothing for us.
	const shut = await person('shut');
	await shut.page.addInitScript(
		`for(const k of ['localStorage','sessionStorage'])Object.defineProperty(window,k,{get(){throw new DOMException('denied','SecurityError')}})`
	);
	await shut.go(BASE);
	await shut.until(
		`document.querySelectorAll('.book').length>2&&!!document.querySelector('#me')`,
		'opens'
	);
	await shut.choose('You are', 'Dave');
	await shut.until(`!!${row('Bay')}`, 'rooms');
	ok('the lobby works with storage blocked', shut.errors.length === 0, shut.errors);
	await shut.go(`${BASE}/r/${dusk}?as=dave`);
	await shut.until(`!!document.querySelector('.room')`, 'room');
	ok('and a room opens', shut.errors.length === 0, shut.errors);

	// On a phone.
	const phone = await person('phone', { w: 390, h: 780, mobile: true });
	await lobby(phone, 'Dave');
	await phone.until(`!!${row('Bay')}`, 'rooms');
	await more(phone, 'Bay', 'Delete');
	await phone.shot('phone');
	await soon(
		'no sideways scroll on a phone',
		async () => (await phone.js('document.documentElement.scrollWidth')) === 390,
		() => phone.js('document.documentElement.scrollWidth')
	);
});
