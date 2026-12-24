import { BASE, ok, soon, test, wait } from '../lib';

test('an evening at one table', async ({ person }) => {
	const gm = await person('gm'),
		alice = await person('alice'),
		bob = await person('bob');

	// The GM makes a room from the home page.
	await gm.go(BASE);
	await gm.until(`document.querySelectorAll('.book').length>2`, 'systems listed');
	await gm.choose('You are', 'Carol');
	await gm.shot('0-home');
	await gm.book('Mill Creek');
	await gm.until(
		`location.pathname.startsWith('/r/')&&!!document.querySelector('.window')`,
		'room opens'
	);
	const url = await gm.js(`location.origin+location.pathname`);
	await alice.go(url + '?as=alice');
	await bob.go(url + '?as=bob');
	for (const p of [alice, bob]) await p.until(`!!document.querySelector('.window')`, 'joins');
	await soon('three panes and no bottom bar', () =>
		gm.js(
			`(()=>{const c=[...document.querySelector('.room').children];return c.length===3&&c.every(e=>Math.round(e.getBoundingClientRect().height)===800)})()`
		)
	);
	ok(
		'a player does not see the hidden cellar or page',
		!(await bob.has('.tree .thing|The cellar')) &&
			!(await bob.has('.tree .thing|Torn page')) &&
			(await gm.has('.tree .thing|The cellar'))
	);
	await gm.shot('1-gm');

	// Owners.
	for (const n of ['Alice', 'Bob']) {
		await gm.click(`.tree .thing|${n}`);
		await soon(
			`one click shows ${n}`,
			async () => (await gm.detail()) === n,
			() => gm.detail()
		);
		await gm.choose('Owner', n);
	}
	await alice.until(
		`[...document.querySelectorAll('.tree .thing')].some(x=>x.dataset.tip.includes('Alice')&&x.textContent.trim()==='Alice')`
	);

	// Windows.
	await alice.click('.tree .thing|Alice', 2);
	await soon('double-click opens a window', () =>
		alice.js(`!!document.querySelector('.window[aria-label=Alice]')`)
	);
	const W = (p, n) =>
		p.js(
			`(()=>{const r=document.querySelector('.window[aria-label="${n}"]').getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)})()`
		);
	let r0 = await W(alice, 'Alice'),
		g = await alice.at('.window[aria-label=Alice] header', 0.3);
	await alice.drag(g, [g[0] + 80, g[1] + 50]);
	let r1 = await W(alice, 'Alice');
	ok('a window drags by its title', r1[0] - r0[0] === 80 && r1[1] - r0[1] === 50, [r0, r1]);
	g = await alice.at('.window[aria-label=Alice] .se');
	await alice.drag(g, [g[0] + 30, g[1] + 40]);
	r0 = await W(alice, 'Alice');
	ok('a corner resizes it', r0[2] - r1[2] === 30 && r0[3] - r1[3] === 40, [r1, r0]);
	ok(
		'Bob’s windows stay as they were',
		!(await bob.js(`!!document.querySelector('.window[aria-label=Alice]')`))
	);

	// The shot by hand.
	await alice.click('.window[aria-label=Alice] [aria-label="Roll Shoot"]');
	await bob.until(`document.querySelector('[role=log] li')?.textContent.includes('Shoot')`);
	await soon(
		'Shoot is judged for everyone',
		async () => /^Alice: Shoot: \(1D100<=50\) → \d+ → [\w /]+$/.test((await bob.log())[0]),
		async () => (await bob.log())[0]
	);
	await alice.click('.tree .thing|Revolver', 2);
	await alice.click('.window[aria-label=Revolver] [aria-label="Roll Damage"]');
	await bob.until(`/1D10\\)/.test(document.querySelector('[role=log] li').textContent)`);
	await soon(
		'Damage reaches Bob without its name',
		async () => /^Alice: \(1D10\) → \d+$/.test((await bob.log())[0]),
		async () => (await bob.log())[0]
	);
	await gm.click('.tree .thing|Cultist');
	await gm.type('.detail .field input', '-7');
	await gm.until(`document.querySelector('[role=log] li').textContent.includes('HP')`);
	await soon(
		'−7 typed takes seven off, logged',
		async () => (await gm.log())[0] === 'Carol (GM): Cultist: HP 9 → 2',
		async () => (await gm.log())[0]
	);
	ok(
		'the GM log line about the Cultist’s HP never reaches Bob',
		!bob.frames.some((f) => f.includes('9 → 2'))
	);

	// Rope into the Backpack.
	const rope = await alice.js(
		`[...document.querySelectorAll('.map .thing')].find(x=>x.dataset.tip.startsWith('Rope')).dataset.drop`
	);
	await alice.click('.window[aria-label=Revolver] [data-close]');
	g = await alice.at('.window[aria-label=Alice] header', 0.3);
	await alice.drag(g, [g[0] + 320, g[1] + 120]);
	await alice.settled();
	const before = bob.frames.length;
	await alice.drag(`.map [data-drop="${rope}"]`, `.window[aria-label=Alice] .thing|Backpack`, () =>
		alice.shot('2-drag')
	);
	await alice.until(
		`[...document.querySelectorAll('.tree .thing')].find(x=>x.dataset.drop==='${rope}').dataset.tip.includes('Alice')`,
		'the rope is hers'
	);
	await bob.until(`!document.querySelector('[data-drop="${rope}"]')`, 'the rope leaves Bob’s page');
	await alice.click(`.tree [data-drop="${rope}"]`);
	await alice.type('.side input.name', 'Silk rope');
	await alice.settled();
	const sent = bob.frames.slice(before),
		after = sent.slice(sent.findIndex((f) => f.includes('"k":"del"')));
	ok(
		`Bob’s socket (${after.length} messages) never receives it again`,
		after.length > 0 &&
			!after.some(
				(f) => /silk/i.test(f) || f.replace(/{"k":"del","p":\["things","\w+"\]}/, '').includes(rope)
			),
		after.filter((f) => f.includes(rope))
	);
	await soon(
		'Bob reads only that she took it',
		async () => (await bob.log())[0] === 'Alice: takes Rope',
		async () => (await bob.log())[0]
	);
	await alice.drag(`.tree [data-drop="${rope}"]`, '.tree .thing|Bob');
	await bob.until(`!!document.querySelector('.tree [data-drop="${rope}"]')`);
	await bob.click(`.tree [data-drop="${rope}"]`);
	await soon(
		'dragged onto Bob it is his',
		async () => (await bob.picked('Owner')) === 'Bob, as its holder',
		() => bob.picked('Owner')
	);
	await bob.click('.tree .thing|Alice');
	await soon('Bob cannot edit Alice', () =>
		bob.js(`!document.querySelector('.detail input')&&!document.querySelector('.detail .select')`)
	);

	// Tokens.
	const cell = async (p, n) =>
		p.js(
			`(()=>{const m=document.querySelector('.map').getBoundingClientRect(),t=[...document.querySelectorAll('.map .thing')].find(x=>x.dataset.tip.startsWith('${n} (')).getBoundingClientRect();return [Math.floor((t.x-m.x)/48),Math.floor((t.y-m.y)/48)].join()})()`
		);
	const mapAt = async (p, x, y) =>
		p.js(
			`(()=>{const m=document.querySelector('.map').getBoundingClientRect();return [m.x+${x}*48+24,m.y+${y}*48+24]})()`
		);
	await gm.click('.tree .thing|The old mill');
	await gm.drag('.map .thing|Cultist', await mapAt(gm, 5, 3));
	await bob.until(
		`(()=>{const m=document.querySelector('.map').getBoundingClientRect(),t=[...document.querySelectorAll('.map .thing')].find(x=>x.dataset.tip.startsWith('Cultist (')).getBoundingClientRect();return Math.floor((t.x-m.x)/48)===5})()`
	);
	await soon(
		'a token the GM moves moves for Bob',
		async () => (await cell(bob, 'Cultist')) === '5,3',
		() => cell(bob, 'Cultist')
	);
	await alice.click('.tree .thing|The old mill');
	await alice.drag('.map .thing|Alice', '.map .thing|Bob');
	await alice.until(`true`);
	await wait(150);
	await soon(
		'walking up to Bob stands beside him',
		async () =>
			(await cell(gm, 'Alice')) === (await cell(gm, 'Bob')) &&
			(await gm.js(
				`[...document.querySelectorAll('.map .thing')].some(x=>x.dataset.tip.startsWith('Alice ('))`
			)),
		async () => [await cell(gm, 'Alice'), await cell(gm, 'Bob')]
	);
	await bob.drag(await bob.at('.map .thing|Alice', 0.5, 0.06), await mapAt(bob, 8, 1));
	await soon(
		'Bob cannot move Alice',
		async () => (await bob.toast()) === "Alice isn't yours to move.",
		() => bob.toast()
	);
	await alice.drag('.tree .thing|Alice', '.tree .thing|Lamp oil');
	await soon(
		'nothing goes inside itself',
		async () => /can't go inside itself/.test(await alice.toast()),
		() => alice.toast()
	);
	await alice.click('[role=alert] button');

	// Show a hidden note.
	await gm.click('.tree .thing|Torn page');
	await gm.click('.side button|Show to everyone');
	await soon(
		'a hidden note is not shown by mistake',
		async () => /Nobody else sees/.test(await gm.toast()),
		() => gm.toast()
	);
	await gm.choose('Seen by', 'Everyone');
	await gm.click('.side button|Show to everyone');
	await bob.until(`!!document.querySelector('.window[aria-label="Torn page"]')`, 'handout');
	await soon('shown, it opens on Bob’s screen', () =>
		bob.js(
			`document.querySelector('.window[aria-label="Torn page"] .value').textContent==='The wheel turns when no one is near.'`
		)
	);

	// Make things.
	await alice.click('.tree .thing|Alice');
	await alice.click('.side .add button|Item');
	await alice.until(
		`document.activeElement?.classList.contains('name')`,
		'new name is ready to type'
	);
	await alice.write('Lantern');
	await alice.key('Enter');
	await alice.until(
		`[...document.querySelectorAll('.tree .thing')].some(x=>x.textContent.trim()==='Lantern')`
	);
	await soon(
		'a made thing is named at once',
		async () => (await alice.detail()) === 'Lantern',
		() => alice.detail()
	);
	await alice.click('.tree .thing|Alice');
	await alice.js(`document.querySelector('.detail form input').focus()`);
	await alice.write('Luck');
	await alice.js(`document.querySelectorAll('.detail form input')[1].focus()`);
	await alice.write('55');
	await alice.key('Enter');
	await alice.until(
		`[...document.querySelectorAll('.detail .field label')].some(l=>l.textContent==='Luck')`
	);
	ok('a field is added', true);
	await alice.type('.side section form input', '.ra Luck');
	await alice.settled();
	await soon(
		'.ra Luck checks it',
		async () => /\(1D100<=55\)/.test((await alice.log())[0]),
		async () => (await alice.log())[0]
	);
	await alice.type('.side section form input', '1d100<={Lukc}');
	await alice.settled();
	await soon(
		'a wrong field name rolls nothing',
		async () => (await alice.toast()) === 'No field Lukc.',
		() => alice.toast()
	);
	await alice.click('[role=alert] button');
	await alice.type('.side section form input', '.rh 1d6');
	await alice.settled();
	await soon(
		'a hidden roll stays between her and the GM',
		async () =>
			(await bob.log())[0] === 'Alice: rolls in secret' && /secret\)$/.test((await gm.log())[0]),
		async () => [(await bob.log())[0], (await gm.log())[0]]
	);

	// Typing survives someone else's change.
	await bob.click('.tree .thing|Bob');
	await bob.click('.detail .field input');
	await bob.write('-3');
	await gm.click('.tree .thing|Bob');
	await gm.type('.detail .field input', '-2');
	await gm.settled();
	await soon(
		'another’s change does not wipe what Bob is typing',
		async () => (await bob.js(`document.activeElement.value`)) === '-3',
		() => bob.js(`document.activeElement.value`)
	);
	await bob.key('Enter');
	await bob.until(
		`document.querySelector('.detail .field input').value==='6'`,
		'both changes count (11-2-3)'
	);
	ok('both changes count', true);

	// Snap, fill, fold, reload.
	g = await alice.at('.window[aria-label=Alice] header', 0.3);
	const area = await alice.js(
		`(()=>{const r=document.querySelector('.playground').getBoundingClientRect();return [r.x,r.width,r.height]})()`
	);
	await alice.drag(g, [area[0] + 3, 400]);
	r0 = await W(alice, 'Alice');
	ok(
		'it snaps to half',
		r0.join() === [area[0], 0, area[1] / 2, area[2]].map(Math.round).join(),
		r0
	);
	await alice.click('[aria-label="Hide the detail"]');
	await alice.click('.window[aria-label=Alice] [aria-label="Roll Shoot"]');
	await alice.until(`!!document.querySelector('.rolled')`);
	ok('with the log folded away a roll still shows', true);
	await alice.click('[aria-label="Show the detail"]');
	await alice.shot('3-alice');
	await gm.shot('4-gm-late');
	await bob.shot('5-bob');
	const wins = await alice.js(
		`[...document.querySelectorAll('.window')].map(w=>w.ariaLabel).sort().join()`
	);
	await alice.go(url);
	await alice.until(`document.querySelectorAll('.window').length>1`);
	await soon(
		'a reload keeps the windows and the log',
		async () =>
			(await alice.js(
				`[...document.querySelectorAll('.window')].map(w=>w.ariaLabel).sort().join()`
			)) === wins && (await alice.log()).length > 5,
		async () => wins
	);

	// Save as a system and open it.
	await gm.click('.tree .thing|Mill Creek');
	await gm.type('.side input.name', 'Mill Creek, night two');
	await gm.shot('6-room');
	await gm.click('.side button|Save as system');
	await gm.until(`!!document.querySelector('[role=alert]')`);
	await soon(
		'the table saves',
		async () => /^Saved Mill Creek, night two/.test(await gm.toast()),
		() => gm.toast()
	);
	const shape = (p) =>
		p.js(
			`(()=>{return [...document.querySelectorAll('.tree > .row')].map(l=>l.style.getPropertyValue('--depth')+' '+l.textContent.trim()).join('\\n')})()`
		);
	const was = await shape(gm);
	const dave = await person('dave');
	await dave.go(BASE);
	await dave.until(
		`[...document.querySelectorAll('.book .title')].some(o=>o.textContent==='Mill Creek, night two')`,
		'the system is listed'
	);
	// Other stories put books on this shelf too.
	const foot = () =>
		dave.js(
			`[...document.querySelectorAll('.book')].find(b=>b.querySelector('.title').textContent==='Mill Creek, night two').querySelector('.foot').textContent.trim()`
		);
	await soon('its book says who saved it', async () => /^Carol, today/.test(await foot()), foot);
	await dave.shot('0-shelf');
	await dave.choose('You are', 'Dave');
	await dave.book('Mill Creek, night two');
	await dave.until(`!!document.querySelector('.tree > .row')`);
	await soon(
		'a friend opens the same tree',
		async () => (await shape(dave)) === was,
		async () => [await shape(dave), was]
	);
	await dave.click('.tree .thing|Cultist');
	await soon(
		'with the Cultist still at 2 HP',
		async () => (await dave.js(`document.querySelector('.detail .field input').value`)) === '2'
	);
});
