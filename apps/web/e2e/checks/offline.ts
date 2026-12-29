import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { BASE, make, ok, soon, test, wait } from '../lib';

test('the room goes away and comes back', async ({ person }) => {
	// A wire between the pages and the site that can be cut for the room's sockets only.
	const { port } = new URL(BASE);
	let down = false,
		refused = 0;
	const live = new Set<Duplex>();
	const srv = http.createServer((q, s) => {
		const r = http.request({ port, path: q.url, method: q.method, headers: q.headers }, (a) => {
			s.writeHead(a.statusCode!, a.headers);
			a.pipe(s);
		});
		r.on('error', () => s.destroy());
		q.pipe(r);
	});
	srv.on('upgrade', (q, c, head) => {
		const room = q.url!.startsWith('/api/');
		if (room && down) {
			refused++;
			return c.destroy();
		}
		const t = net.connect(+port, 'localhost', () => {
			t.write(
				`${q.method} ${q.url} HTTP/1.1\r\n` +
					Object.entries(q.headers)
						.map(([k, v]) => `${k}: ${v}`)
						.join('\r\n') +
					'\r\n\r\n'
			);
			t.write(head);
			t.pipe(c);
			c.pipe(t);
		});
		if (room) {
			live.add(c);
			c.on('close', () => live.delete(c));
		}
		for (const s of [t, c])
			s.on('error', () => {
				t.destroy();
				c.destroy();
			});
	});
	await new Promise<void>((r) => srv.listen(0, r));
	const cut = () => {
		down = true;
		for (const c of live) c.destroy();
	};
	const AT = `http://localhost:${(srv.address() as net.AddressInfo).port}`;
	const id = await make('carol', { system: 'mill-creek' });
	const g = await person('gina'),
		p = await person('bob');
	await g.go(`${AT}/r/${id}?as=carol`);
	await g.until(`!!document.querySelector('.window')`);
	await p.go(`${BASE}/r/${id}?as=bob`);
	await p.until(`!!document.querySelector('.window')`);
	const hp = (x) =>
		x.js(
			`document.querySelector('.detail .wide input, .detail .wide .value')?.value ?? document.querySelector('.detail .wide .value')?.textContent`
		);
	await g.click('.tree .thing|Bob');
	await p.click('.tree .thing|Bob');
	await g.type('.detail .wide input', '-4');
	await p.until(`document.querySelector('.detail .wide .value')?.textContent==='7'`);
	ok('a change reaches Bob', true);
	await g.settled();
	cut();
	await g.until(
		`/^Offline/.test(document.querySelector('.toast')?.textContent.trim()??'')`,
		'offline'
	);
	ok('the page says it is offline', true);
	await g.type('.detail .wide input', '-2');
	await soon(
		'offline, 7 less 2 already reads 5',
		async () => (await hp(g)) === '5',
		() => hp(g)
	);
	await g.type('.detail form input:nth-of-type(1)', 'Luck');
	await g.settled();
	const chip = await g.js(`document.querySelector('.toast').textContent.trim()`);
	ok('and counts what it kept', /Offline · 2 unsent/.test(chip), chip);
	await g.shot('d-offline');
	await g.say('1d6');
	await wait(50);
	await soon('a roll is not kept for later', async () =>
		(await g.js(`document.querySelector('.toast').textContent.trim()`)).includes('2 unsent')
	);
	await soon('closing the page would ask first', () =>
		g.js(`!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))`)
	);
	await p.click('.tree .thing|Bob');
	await wait(1500);
	down = false;
	await g.until(
		`!document.querySelector('.toast')||!/^Offline/.test(document.querySelector('.toast').textContent.trim())`,
		'comes back',
		12000
	);
	ok('it comes back by itself', true, refused);
	await p.until(`document.querySelector('.detail .wide .value')?.textContent==='5'`, 'HP 5');
	await wait(400);
	await soon(
		'what was typed offline lands once',
		async () => (await hp(g)) === '5' && (await hp(p)) === '5',
		async () => [await hp(g), await hp(p)]
	);
	await soon('and the new field too', () =>
		p.js(`[...document.querySelectorAll('.detail label')].some(l=>l.textContent==='Luck')`)
	);
	await soon(
		'nothing is missing from the log',
		async () => (await g.log()).filter((l) => /HP|Luck/.test(l)).length === 3,
		() => g.log()
	);

	// Undo
	const undo = () => g.key('ControlOrMeta+z');
	await g.js(`document.activeElement.blur()`);
	await undo();
	await undo();
	await p.until(`document.querySelector('.detail .wide .value')?.textContent==='7'`, 'undone');
	await soon(
		'⌘Z twice takes both back',
		async () =>
			!(await p.js(
				`[...document.querySelectorAll('.detail label')].some(l=>l.textContent==='Luck')`
			))
	);
	await g.key('ControlOrMeta+Shift+z');
	await p.until(`document.querySelector('.detail .wide .value')?.textContent==='5'`, 'redone');
	ok('⇧⌘Z does one again', true);
	await soon(
		'its line stands again, and the one taken back is struck',
		async () => {
			const [luck, hp] = await p.log();
			return hp === 'Carol (GM): Bob: HP 7 → 5' && /Luck.* \(taken back\)$/.test(luck);
		},
		async () => (await p.log())[0]
	);
	await g.click('.side [aria-label="Take back your last change"]');
	await p.until(`document.querySelector('.detail .wide .value')?.textContent==='7'`, 'button');
	ok('the button does the same', true);
	await g.click('.side [aria-label="Take back your last change"]');
	await g.click('.side [aria-label="Take back your last change"]');
	await g.until(
		`document.querySelector('.toast')?.textContent.includes('Nothing to take back')`,
		'nothing left'
	);
	ok('and says when nothing is left', true);
	await g.js(`document.activeElement.blur()`);
	await g.key('?');
	await g.until(`!!document.querySelector('[role=dialog]')`, 'keys');
	const list = await g.js(
		`document.querySelector('[role=dialog]').textContent.replace(/\\s+/g,' ')`
	);
	ok(
		'? lists the shortcuts',
		/Take back your last change (⌘|Ctrl\+)Z/.test(list) && /(⇧⌘|Ctrl\+Shift\+)Z/.test(list),
		list
	);
	await g.shot('d-keys');
	await g.key('Escape');
	await soon('Escape closes it', async () => !(await g.has('[role=dialog]')));
	await g.click('.tree .thing|Bob');
	await wait(7400);
	await soon('a notice closes by itself', async () => !(await g.has('.toast')));
	await g.shot('d-room');

	// A tab nobody looks at doesn't knock.
	await g.js(
		`Object.defineProperty(document,'hidden',{get:()=>window.__h??false,configurable:true});window.__h=true`
	);
	refused = 0;
	cut();
	await wait(2500);
	ok('a hidden page leaves the room asleep', refused === 0, refused);
	down = false;
	await g.js(`window.__h=false;document.dispatchEvent(new Event('visibilitychange'))`);
	await g.until(`!document.querySelector('.toast')`, 'back');
	ok('and comes back when looked at', true);
	srv.close();
});
