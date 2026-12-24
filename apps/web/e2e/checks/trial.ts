import { BASE, make, NO_VISITORS, ok, soon, test, wait } from '../lib';

test.skip(!!NO_VISITORS, NO_VISITORS);

test('trying a room without an account', async ({ person }) => {
	const p = await person('visitor');
	await p.go(BASE);
	await p.until(`!!document.querySelector('#me')`);
	await p.choose('You are', 'Signed out');
	await p.until(`!!document.querySelector('.google iframe')`, 'google frame', 8000).then(
		() => ok('Google draws its button', true),
		(e) => ok('Google draws its button', false, e.message)
	);
	await wait(1200);
	await p.shot('google');
	await p.click('button|Try a room');
	await wait(1500);
	await p.shot('turnstile');
	await p.until(
		`location.pathname.startsWith('/r/')&&!!document.querySelector('.room')`,
		'the room',
		15000
	);
	ok('a visitor tries a room', true);
	await wait(400);
	await p.shot('tried');
	const link = await p.js('location.pathname');
	await soon(
		'as its GM, called Guest',
		async () => /Guest \(GM\)/.test(await p.js(`document.querySelector('.who').textContent`)),
		() => p.js(`document.querySelector('.who').textContent`)
	);
	await soon(
		'no script of Google or Cloudflare in the room',
		async () =>
			!(await p.js(
				`performance.getEntriesByType('resource').some(e=>/google|cloudflare/.test(e.name))`
			))
	);
	await p.go(BASE);
	await p.until(`!!document.querySelector('header li')`, 'listed');
	await soon(
		'the lobby lists it with its end',
		async () =>
			/gone in (23|24) hours|gone tomorrow/.test(
				await p.js(`document.querySelector('header li').textContent`)
			),
		() => p.js(`document.querySelector('header li').textContent`)
	);
	await p.shot('guest-lobby');
	await p.click('.book');
	await p.until(`!!document.querySelector('main [role=alert]')`);
	await soon('a guest is told to sign in for a room that stays', async () =>
		/Sign in to make a room that stays/.test(
			await p.js(`document.querySelector('main [role=alert]').textContent`)
		)
	);
	const id = await make('dave', { system: 'empty' });
	await p.go(`${BASE}/r/${id}`);
	await p.until(`/Who are you|Sign in to join/.test(document.body.textContent)`, 'turned away');
	ok('and gets into no other room', !(await p.has('.room')));
	const q = await person('friend');
	await q.go(`${BASE}${link}?as=erin`);
	await q.until(`!!document.querySelector('.room')`);
	ok('someone with an account joins the room by its link', true);
});
