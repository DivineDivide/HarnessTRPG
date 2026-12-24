import { BASE, make, ok, soon, test, wait, type Person } from '../lib';

test('maps, the tray and places', async ({ person }) => {
	const room = await make('carol', { system: 'mill-creek' });

	// The GM's other hand: a socket that sets the table up and reads what is there.
	const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/rooms/${room}/ws?as=carol`);
	let mid = 0;
	const waits = new Map(),
		made: string[] = [];
	const full = new Promise<any>(
		(y) =>
			(ws.onmessage = (e) => {
				const m = JSON.parse(e.data);
				if (m.t === 'full') y(m.view);
				if (m.t === 'made') made.push(m.id);
				if (m.t === 'ack') waits.get(m.mid)?.(m.error);
			})
	);
	const send = async (m) => {
		const id = `s${++mid}`;
		const err = await new Promise((y) => {
			waits.set(id, y);
			ws.send(JSON.stringify({ ...m, mid: id }));
		});
		if (err) throw new Error(JSON.stringify(err));
		return made.at(-1);
	};
	const view = await full,
		id = (n) => view.things.find((t) => t.name === n).id;
	const [mill, cellar, cultist, page, rope, A, B] = [
		'The old mill',
		'The cellar',
		'Cultist',
		'Torn page',
		'Rope',
		'Alice',
		'Bob'
	].map(id);
	const pages: Person[] = [];
	const gm = await person('gm'),
		alice = await person('alice'),
		bob = await person('bob');
	pages.push(gm, alice, bob);
	for (const [p, as] of [
		[gm, 'carol'],
		[alice, 'alice'],
		[bob, 'bob']
	] as [Person, string][])
		await p.go(`${BASE}/r/${room}?as=${as}`);
	for (const p of pages) await p.until(`!!document.querySelector('.map .cell')`, 'the map');
	await send({ t: 'owner', id: A, owner: 'alice' });
	await send({ t: 'owner', id: B, owner: 'bob' });
	const spot = (p, x, y) =>
		p.js(
			`(r=>[r.x+${x}*48,r.y+${y}*48])(document.querySelector('.window[data-window="${mill}"] .map').getBoundingClientRect())`
		);
	const token = (t) => `.map .thing[data-drop="${t}"]`;

	// Where a token is drawn, in squares, how wide it is, and in whose hand.
	const where = (p, t) =>
		p.js(
			`(e=>{if(!e)return null;const c=e.closest('.cell'),m=e.closest('.map').getBoundingClientRect(),r=c.getBoundingClientRect();return {x:(r.x-m.x-3)/48,y:(r.y-m.y-3)/48,w:Math.round(r.width+6)/48,by:c.querySelector('.by')?.textContent.trim()}})(document.querySelector('${token(t)}'))`
		);
	const at = async (p, t) => {
		const w = await where(p, t);
		return w && [w.x, w.y].map((n) => Math.round(n * 10) / 10).join();
	};
	const settle = async (p, t, to) => {
		for (let i = 0; i < 60; i++) {
			if ((await at(p, t)) === to) return to;
			await wait(40);
		}
		return at(p, t);
	};
	const mouse = (p, type, [x, y]) =>
		p.cdp('Input.dispatchMouseEvent', {
			type,
			x,
			y,
			button: 'left',
			buttons: type === 'mouseReleased' ? 0 : 1,
			clickCount: 1
		});
	const slide = async (p, a, z, n = 6, ms = 40) => {
		for (let i = 1; i <= n; i++) {
			await mouse(p, 'mouseMoved', [
				a[0] + ((z[0] - a[0]) * i) / n,
				a[1] + ((z[1] - a[1]) * i) / n
			]);
			await wait(ms);
		}
	};
	const news = (p, from) => p.frames.slice(from).filter((f) => !f.startsWith('{"t":"rtc"'));

	// An old room.
	await soon('an old room has no tray, and only Map and List', () =>
		gm.js(
			`!document.querySelector('[data-tray]')&&[...document.querySelectorAll('.window .look button')].map(b=>b.textContent.trim()).join()==='Map,List'`
		)
	);
	await soon(
		'and its tokens where they stood, as big as they were',
		async () =>
			(await at(bob, A)) === '2,4' &&
			(await at(bob, cultist)) === '9,2' &&
			(await bob.js(
				`Object.values((r=>({w:r.width,h:r.height}))(document.querySelector('${token(A)} .mark').getBoundingClientRect())).join()`
			)) === '36,36'
	);

	// Seen live, once everyone has heard who is here.
	await wait(500);
	let from = await gm.at(token(cultist)),
		heard = alice.frames.length;
	await mouse(gm, 'mousePressed', from);
	await slide(gm, from, await spot(gm, 7.5, 4.5));
	await alice.until(`!!document.querySelector('.held')`, 'held');
	const near = async (x, y) => {
		const { x: cx, y: cy, by } = (await where(alice, cultist)) ?? {};
		return by === 'Carol' && Math.abs(cx - x) < 0.2 && Math.abs(cy - y) < 0.2;
	};
	await soon(
		'Alice sees the token in Carol’s hand',
		() => near(7, 4),
		() => where(alice, cultist)
	);
	await slide(gm, await spot(gm, 7.5, 4.5), await spot(gm, 5.5, 3.5));
	await soon(
		'Alice sees the token move before it is dropped, with who has it',
		() => near(5, 3),
		() => where(alice, cultist)
	);
	await alice.shot('m1-held');
	await gm.shot('m1-gm');
	await soon('in Carol’s colour', () =>
		alice.js(
			`(c=>getComputedStyle(c).outlineColor!=='rgba(0, 0, 0, 0)'&&getComputedStyle(c).getPropertyValue('--tint').startsWith('var(--person-')||c.style.getPropertyValue('--tint'))(document.querySelector('.held'))`
		)
	);
	ok('nothing is saved yet', !news(alice, heard).some((f) => f.startsWith('{"t":"change"')));
	await mouse(gm, 'mouseReleased', await spot(gm, 5.5, 3.5));
	await soon(
		'dropped, it stands there for everyone',
		async () =>
			(await settle(alice, cultist, '5,3')) === '5,3' &&
			(await settle(bob, cultist, '5,3')) === '5,3',
		async () => [await at(alice, cultist)]
	);
	await wait(150);
	let got = news(alice, heard);
	ok('one drop is one change', got.filter((f) => f.startsWith('{"t":"change"')).length === 1, got);
	await soon('and nobody holds it any more', async () => !(await alice.has('.held')));
	from = await gm.at(token(cultist));
	await mouse(gm, 'mousePressed', from);
	await slide(gm, from, await spot(gm, 8.5, 5.5));
	await alice.until(`!!document.querySelector('.held')`, 'held again');
	const out = await gm.at('.side header .who');
	await slide(gm, await spot(gm, 8.5, 5.5), out, 3);
	await mouse(gm, 'mouseReleased', out);
	await alice.until(`!document.querySelector('.held')`, 'let go');
	const mids: number[] = [];
	for (let i = 0; i < 6; i++) {
		mids.push((await where(alice, cultist)).x);
		await wait(30);
	}
	await soon(
		'let go outside, it glides back',
		async () =>
			(await settle(alice, cultist, '5,3')) === '5,3' && mids.some((x) => x > 5.02 && x < 7.98),
		async () => mids
	);

	// Hidden.
	await gm.settled();
	await Promise.all([alice.quiet(), bob.quiet()]);
	const [ha, hb] = [alice.frames.length, bob.frames.length];
	from = await gm.at(token(page));
	await mouse(gm, 'mousePressed', from);
	await slide(gm, from, await spot(gm, 3.5, 6.5));
	await wait(150);
	await mouse(gm, 'mouseReleased', await spot(gm, 3.5, 6.5));
	await settle(gm, page, '3,6');
	await wait(300);
	await soon(
		'the GM moves a hidden token',
		async () => (await at(gm, page)) === '3,6',
		() => at(gm, page)
	);
	ok(
		'and not a word of it reaches Alice or Bob',
		!news(alice, ha).length && !news(bob, hb).length && !alice.frames.some((f) => f.includes(page)),
		[news(alice, ha), news(bob, hb)]
	);

	// Sizes.
	await send({ t: 'addField', id: cultist, label: 'Size', text: '2' });
	await bob.until(
		`document.querySelector('${token(cultist)}').closest('.cell').dataset.across==='2'`,
		'grows'
	);
	await soon(
		'a Size of 2 covers 2 × 2, for Bob too who may not look inside',
		async () => (await where(bob, cultist)).w === 2
	);
	await gm.drag(await gm.at(token(cultist), 0.25, 0.25), await spot(gm, 11.5, 7.5));
	await soon(
		'on the last column it stays on the map',
		async () =>
			(await settle(bob, cultist, '10,6')) === '10,6' && (await at(gm, cultist)) === '10,6',
		() => at(bob, cultist)
	);
	await gm.drag(await gm.at(token(cultist), 0.75, 0.75), await spot(gm, 4.5, 5.5));
	await soon(
		'it drops by the square it is held by',
		async () => (await settle(bob, cultist, '3,4')) === '3,4',
		() => at(bob, cultist)
	);
	await alice.drag(token(A), await spot(alice, 3.5, 4.5));
	await settle(gm, A, '3,4');
	await soon('a small one stands on top of it', () =>
		gm.js(
			`(r=>document.elementFromPoint(r.x+20,r.y+20).closest('.thing').dataset.drop==='${A}')(document.querySelector('${token(A)}').getBoundingClientRect())`
		)
	);
	await gm.shot('m2-size');

	// By keyboard.
	await alice.click(token(A));
	await alice.settled();
	await bob.quiet();
	heard = bob.frames.length;
	for (let i = 0; i < 3; i++) await alice.page.keyboard.down('ArrowRight');
	await alice.page.keyboard.up('ArrowRight');
	await soon(
		'an arrow key held for three squares moves it three',
		async () => (await settle(bob, A, '6,4')) === '6,4',
		() => at(bob, A)
	);
	await wait(100);
	ok('in one change', news(bob, heard).length === 1, news(bob, heard));
	await alice.key('ArrowUp');
	await soon(
		'and pressed once, one',
		async () => (await settle(bob, A, '6,3')) === '6,3',
		() => at(bob, A)
	);
	const back = '.side [aria-label="Take back your last change"]',
		again = '.side [aria-label="Do it again"]';
	await alice.click(back);
	await alice.click(back);
	await soon(
		'each is one step to take back',
		async () => (await settle(bob, A, '3,4')) === '3,4',
		() => at(bob, A)
	);
	await alice.click(again);
	await alice.click(again);
	await soon(
		'and to do again',
		async () => (await settle(bob, A, '6,3')) === '6,3',
		() => at(bob, A)
	);
	await alice.click(token(cultist));
	await alice.js(`document.querySelector('${token(A)}').focus()`);
	await alice.key(' ');
	await soon(
		'Space selects a token and opens nothing',
		async () =>
			(await alice.detail()) === 'Alice' && !(await alice.has(`.window[data-window="${A}"]`)),
		() => alice.detail()
	);

	// The tray.
	from = await alice.at(token(rope));
	await mouse(alice, 'mousePressed', from);
	await slide(alice, from, await spot(alice, 5.5, 2.5), 3);
	const bar = await alice.at('[data-tray]');
	await slide(alice, await spot(alice, 5.5, 2.5), bar, 3);
	await alice.shot('m3-bar');
	await soon('while she drags, the title bar is where to drop it off the map', () =>
		alice.js(
			`(r=>r.y===document.querySelector('.window[data-window="${mill}"]').getBoundingClientRect().y+1&&r.bottom<=document.querySelector('.map').getBoundingClientRect().y+1)(document.querySelector('[data-tray]').getBoundingClientRect())`
		)
	);
	await mouse(alice, 'mouseReleased', bar);
	await alice.until(
		`!!document.querySelector('[data-tray] .thing[data-drop="${rope}"]')`,
		'in the tray'
	);
	await bob.until(`!document.querySelector('${token(rope)}')`, 'off Bob’s map');
	await soon('off the map it lies in the tray, and is still in the scene', () =>
		bob.js(`!!document.querySelector('.tree .thing[data-drop="${rope}"]')`)
	);
	await wait(100);
	await alice.shot('m4-tray');
	await soon('the GM’s tray has it too', () => gm.has(`[data-tray] .thing[data-drop="${rope}"]`));
	await alice.drag(`[data-tray] .thing[data-drop="${rope}"]`, await spot(alice, 7.5, 1.5));
	await soon(
		'and goes back on the map',
		async () => (await settle(bob, rope, '7,1')) === '7,1' && !(await alice.has('[data-tray]')),
		() => at(bob, rope)
	);
	await send({ t: 'move', id: B, to: view.room });
	await bob.until(
		`!!document.querySelector('[data-tray] .thing[data-drop="${B}"]')`,
		'Bob in his tray'
	);
	ok(
		'what stands beside the scene is offered to whoever may take it',
		!(await alice.has(`[data-tray] .thing[data-drop="${B}"]`))
	);
	await bob.click(`[data-tray] .thing[data-drop="${B}"]`);
	await bob.key('ArrowDown');
	await bob.until(
		`!!document.querySelector('${token(B)}')&&document.activeElement.dataset.drop==='${B}'`,
		'by keyboard'
	);
	ok('an arrow key puts it on the map, and the keys stay with it', true);

	// Places.
	const valley = await send({ t: 'add', parent: view.room, kind: 'scene' });
	await send({ t: 'rename', id: valley, name: 'The valley' });
	const grove = await send({ t: 'add', parent: valley, kind: 'scene' });
	await send({ t: 'seen', id: grove, who: [] });
	await send({ t: 'rename', id: grove, name: 'Sunken grove' });
	const shrine = await send({ t: 'add', parent: grove, kind: 'scene' });
	await send({ t: 'rename', id: shrine, name: 'Shrine' });
	await send({ t: 'move', id: mill, to: valley });
	await send({ t: 'move', id: cellar, to: valley });
	await send({ t: 'open', id: cellar, who: ['alice'] });
	await send({ t: 'seen', id: cellar, who: 'all' });
	for (const p of pages) {
		await p.click('.tree .thing|The valley', 2);
		await p.click(`.window[data-window="${valley}"] .look button|Places`);
		await p.until(`!!document.querySelector('.places')`, 'places');
	}
	const shown = (p) =>
			p.js(`[...document.querySelectorAll('.places .place b')].map(b=>b.textContent).join()`),
		lines = (p) => p.js(`document.querySelectorAll('.places > svg path').length`);
	await soon(
		'the GM sees every place, each with its line',
		async () =>
			(await shown(gm)) === 'The valley,Sunken grove,Shrine,The old mill,The cellar' &&
			(await lines(gm)) === 4,
		async () => [await shown(gm), await lines(gm)]
	);
	await soon(
		'Bob sees no hidden place and no line to it',
		async () =>
			(await shown(bob)) === 'The valley,The old mill,The cellar' &&
			(await lines(bob)) === 2 &&
			!bob.frames.some((f) => /Sunken grove|Shrine/.test(f) || f.includes(shrine!)),
		() => shown(bob)
	);
	await soon(
		'and who is in each',
		async () =>
			(await bob.js(
				`[...document.querySelectorAll('.place[data-place="${mill}"] .face')].map(f=>f.ariaLabel).sort().join()`
			)) === 'Alice,Bob,Cultist'
	);
	const here = (p) => p.js(`document.querySelector('.place.here b')?.textContent`),
		node = (p) => `.place[data-place="${p}"]`;
	await gm.click(node(mill));
	await bob.until(`!!document.querySelector('.place.here')`, 'here');
	await soon(
		'pressing a place marks it for the group',
		async () => (await here(alice)) === 'The old mill' && (await here(bob)) === 'The old mill'
	);
	await soon(
		'and the log says so',
		async () => (await bob.log())[0] === 'Carol (GM): leads the group to The old mill',
		async () => (await bob.log())[0]
	);
	await gm.settled();
	await Promise.all([alice.quiet(), bob.quiet()]);
	const [fa, fb] = [alice.frames.length, bob.frames.length];
	await gm.click(`.tree .thing[data-drop="${valley}"]`);
	await gm.click(node(cellar));
	await alice.until(
		`!!document.querySelector('.window[data-window="${cellar}"]')`,
		'opens for Alice'
	);
	await wait(400);
	await soon(
		'pressing a closed one opens it for Alice',
		async () => (await here(alice)) === 'The cellar'
	);
	ok(
		'and not for Bob, whose page hears no word of it',
		!(await bob.has(`.window[data-window="${cellar}"]`)) &&
			!news(bob, fb).length &&
			(await here(bob)) === 'The old mill',
		news(bob, fb)
	);
	await gm.click(`.tree .thing[data-drop="${valley}"]`);
	await gm.shot('m5-places');
	await bob.shot('m5-bob');
	await gm.drag(node(cellar), node(mill));
	await bob.until(
		`document.querySelectorAll('.places > svg path').length===2&&document.querySelector('${node(cellar)}').offsetLeft>document.querySelector('${node(mill)}').offsetLeft`,
		'hung'
	);
	ok('dragged onto another, a place hangs there', true);
	await soon(
		'and a drag is no press',
		async () => (await here(gm)) === 'The cellar' && !(await gm.log())[0].includes('leads'),
		() => gm.log().then((l) => l[0])
	);
	await bob.settled();
	const lead = bob.frames.length;
	await bob.click(`.tree .thing[data-drop="${valley}"]`);
	await bob.click(node(mill));
	await bob.settled();
	ok(
		'a player’s press opens it for them alone',
		!news(alice, fa).some((f) => f.includes('leads the group') && f.includes('The old mill')) &&
			news(bob, lead).every((f) => !f.includes('leads'))
	);

	await gm.js(`document.querySelector('${node(mill)}').focus()`);
	await gm.key('Enter');
	await bob.until(
		`document.querySelector('[role=log] li')?.textContent.includes('leads the group to The old mill')`,
		'by Enter'
	);
	ok('Enter goes to a place, too', true);

	// By finger, on the GM's phone.
	const phone = await person('phone', { w: 390, h: 780, mobile: true });
	pages.push(phone);
	await phone.go(`${BASE}/r/${room}?as=carol`);
	await phone.until(`!!document.querySelector('.window')`, 'phone');
	const tapTree = async (t) => {
		if (!(await phone.has('.tree'))) await phone.tap('[aria-label="Show the tree"]');
		await wait(100);
		await phone.tap(`.tree .thing[data-drop="${t}"]`);
		await phone.settled();
		if (await phone.has('.tree')) await phone.tap(`.tree .thing[data-drop="${t}"]`);
		await wait(150);
	};
	await tapTree(mill);
	await phone.until(`!!document.querySelector('${token(A)}')`, 'the mill on a phone');
	const head = await phone.at(`.window[data-window="${mill}"] header`, 0.3);
	await phone.touch(await phone.at(token(page)), head);
	await phone.until(
		`!!document.querySelector('[data-tray] .thing[data-drop="${page}"]')`,
		'off by finger'
	);
	ok('a finger takes a token off the map', true);
	await phone.shot('m6-phone');
	await phone.touch(
		await phone.at(`[data-tray] .thing[data-drop="${page}"]`),
		await spot(phone, 1.5, 6.5)
	);
	await soon(
		'and puts it back',
		async () => (await settle(gm, page, '1,6')) === '1,6',
		() => at(gm, page)
	);
	await tapTree(valley);
	await phone.tap(`.window[data-window="${valley}"] .look button|Places`);
	await phone.until(`!!document.querySelector('.places')`, 'places on a phone');
	await phone.shot('m7-phone');
	await phone.touch(await phone.at(node(cellar), 0.1), [195, 120], 400);
	await gm.until(
		`document.querySelector('${node(cellar)}').offsetLeft===document.querySelector('${node(mill)}').offsetLeft`,
		'hung on the valley by finger'
	);
	ok('a finger that rests, then drags, hangs a place elsewhere', true);

	// Cut off in the middle of a drag.
	await alice.click(`.tree .thing[data-drop="${mill}"]`);
	from = await alice.at(token(A));
	await mouse(alice, 'mousePressed', from);
	await slide(alice, from, await spot(alice, 2.5, 2.5));
	await bob.until(
		`document.querySelector('${token(A)}').closest('.cell').classList.contains('held')`,
		'Bob sees Alice walk'
	);
	const taken = Date.now();
	await wait(8000);
	const long = await bob.has('.held');
	await bob.until(`!document.querySelector('.held')`, 'silence ends it', 5000);
	await soon(
		'ten seconds without a word, and it is back where it stood',
		async () => long && Date.now() - taken > 9000 && (await settle(bob, A, '6,3')) === '6,3',
		async () => [long, Date.now() - taken, await at(bob, A)]
	);
	await slide(alice, await spot(alice, 2.5, 2.5), await spot(alice, 4.5, 5.5));
	await bob.until(`!!document.querySelector('.held')`, 'she moves on');
	ok('she moves on, and it is in her hand again', true);
	alice.cdp('Page.close').catch(() => {});
	await bob.until(`!document.querySelector('.held')`, 'no ghost', 3000);
	await soon(
		'a page that is closed leaves no ghost',
		async () => (await settle(bob, A, '6,3')) === '6,3',
		() => at(bob, A)
	);
});
