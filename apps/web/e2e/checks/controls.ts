import { BASE, BOX, CHAT, make, ok, soon, test, wait } from '../lib';

test('every control is the site’s own, by mouse and by key', async ({ person }) => {
	const id = await make('carol', { system: 'mill-creek' });
	const p = await person('gm'),
		q = await person('bob');
	await p.go(`${BASE}/r/${id}?as=carol`);
	await q.go(`${BASE}/r/${id}?as=bob`);
	for (const x of [p, q]) await x.until(`!!document.querySelector('.window')`);
	const press = async (k) => {
		await p.key(k);
		await wait(50);
	};
	const open = () => p.js(`document.querySelectorAll('.list:popover-open').length`),
		at = () =>
			p.js(
				`document.getElementById(document.activeElement.getAttribute('aria-activedescendant'))?.textContent.trim()`
			);
	await p.click('.tree .thing|Bob', 2);
	await soon(
		'no browser-made control in the room',
		async () => (await p.native()).length === 0,
		() => p.native()
	);
	const owner = await p.js(
			`[...document.querySelectorAll('.side label')].find(l=>l.textContent==='Owner').htmlFor`
		),
		sel = '#' + owner;
	await p.click(sel);
	await soon('a click opens the list', async () => (await open()) === 1);
	await p.click(sel);
	await wait(80);
	await soon('a second click closes it', async () => (await open()) === 0);
	await p.click(sel);
	await p.click([600, 700]);
	await soon('a click elsewhere closes it', async () => (await open()) === 0);
	await p.js(`document.getElementById('${owner}').focus()`);
	await press('Enter');
	await soon(
		'Enter opens it',
		async () => (await open()) === 1 && (await at()) === 'Nobody',
		() => at()
	);
	await press('ArrowDown');
	await soon(
		'the arrow goes down',
		async () => (await at()) === 'GM',
		() => at()
	);
	await press('End');
	await soon(
		'End goes to the last',
		async () => (await at()) === 'Bob',
		() => at()
	);
	await press('Home');
	await press('b');
	await soon(
		'a letter finds a name',
		async () => (await at()) === 'Bob',
		() => at()
	);
	await press('Escape');
	await soon(
		'Escape leaves it as it was',
		async () => (await open()) === 0 && (await p.picked('Owner')) === 'Nobody',
		() => p.picked('Owner')
	);
	await press('b');
	await press('Enter');
	await soon(
		'b, Enter gives Bob his sheet',
		async () => (await p.picked('Owner')) === 'Bob',
		() => p.picked('Owner')
	);
	await soon(
		'and the focus stays on it',
		async () => (await p.js('document.activeElement.id')) === owner
	);
	await press(' ');
	await soon('Space opens it once', async () => (await open()) === 1);
	await press('Escape');

	// Steppers: quick presses are one change, and another's change still counts.
	await q.until(
		`[...document.querySelectorAll('.tree .thing')].some(x=>x.textContent.trim()==='Bob'&&x.dataset.tip.includes('Bob'))`
	);
	await q.click('.tree .thing|Bob', 2);
	const less = '.window[aria-label=Bob] [aria-label="HP, one less"]',
		hp = (x) => x.js(`document.querySelector('.window[aria-label=Bob] .wide input').value`),
		n = (await p.log()).length;
	await q.click(less);
	await q.click(less);
	await q.click(less);
	await soon(
		'three presses show at once',
		async () => (await hp(q)) === '8',
		() => hp(q)
	);
	await p.type('.detail .wide input', '-2');
	await q.until(
		`document.querySelector('.window[aria-label=Bob] .wide input').value==='6'`,
		'both changes'
	);
	await wait(700);
	const lines = (await p.log()).slice(0, (await p.log()).length - n);
	ok(
		'and are logged as one',
		lines.length === 2 && lines.some((l) => /^Bob: HP 9 → 6$/.test(l)),
		lines
	);

	// Looking at a number is not typing one.
	await q.click('.window[aria-label=Bob] .wide input');
	await p.type('.detail .wide input', '3');
	await p.settled();
	await q.key('Enter');
	for (let i = 0; i < 300 && ((await hp(p)) !== '3' || (await hp(q)) !== '3'); i++) await wait(10);
	await wait(200);
	await soon(
		'leaving a number untouched keeps the other’s change',
		async () => (await hp(p)) === '3' && (await hp(q)) === '3',
		async () => [await hp(p), await hp(q)]
	);

	// Chosen people.
	await p.click('.tree .thing|Torn page');
	await p.choose('Seen by', 'Chosen people');
	await p.click('.people button|Bob');
	await q.until(
		`[...document.querySelectorAll('.tree .thing')].some(x=>x.textContent.trim()==='Torn page')`,
		'shown to Bob'
	);
	ok('a name pressed lets him see it', true);
	await p.shot('u-people');

	// Notes.
	await p.click('.tree .thing|How we play', 2);
	await p.settled();
	await p.shot('u-note');
	await soon(
		'no browser-made control on a note',
		async () => (await p.native()).length === 0,
		() => p.native()
	);

	// Tips.
	await p.hover('[aria-label="Play as someone else"]');
	await p.until(
		`document.querySelector('.tip:popover-open')?.textContent==='Play as someone else'`,
		'tip'
	);
	ok('a hint comes on hover', true);
	await p.click(CHAT);
	await p.click(BOX);
	await wait(80);
	await soon('the dice line explains itself, above it', () =>
		p.js(
			`(()=>{const t=document.querySelector('.tip:popover-open')?.getBoundingClientRect();return !!t&&t.bottom<=document.querySelector('${BOX}').getBoundingClientRect().top&&t.right<=1360})()`
		)
	);
	await p.shot('u-tip');
	await p.click('.side .tabs button:first-child');

	// A list low on the screen opens upward and stays on it.
	await p.size(1360, 420);
	await p.click('.tree .thing|Bob');
	await p.click(
		sel.replace(
			owner,
			await p.js(
				`[...document.querySelectorAll('.side label')].find(l=>l.textContent==='Inside').htmlFor`
			)
		)
	);
	await wait(80);
	await soon('a list stays on a low screen', () =>
		p.js(
			`(()=>{const r=document.querySelector('.list:popover-open').getBoundingClientRect();return r.top>=0&&r.bottom<=420&&r.right<=1360})()`
		)
	);
	await p.size(1360, 800);

	// The lobby.
	const l = await person('lobby');
	await l.go(BASE);
	await l.until(`document.querySelectorAll('.book').length>2`);
	await soon(
		'no browser-made control in the lobby',
		async () => (await l.native()).length === 0,
		() => l.native()
	);
	const drop = (text) =>
		l.js(
			`(()=>{const d=new DataTransfer();d.items.add(new File([${JSON.stringify(text)}],'t.json',{type:'application/json'}));for(const t of ['dragover','drop'])document.querySelector('.desk').dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,dataTransfer:d}))})()`
		);
	await drop('not json');
	await l.until(`!!document.querySelector('[role=alert]')`);
	await soon(
		'a wrong file says so',
		async () =>
			(await l.js(`document.querySelector('[role=alert]').textContent`)).startsWith(
				"t.json can't be opened: it isn't JSON"
			),
		() => l.js(`document.querySelector('[role=alert]').textContent`)
	);
	await drop(
		JSON.stringify({ format: 1, dice: 'DiceBot', room: { kind: 'room', name: 'Dropped' } })
	);
	await l.until(`location.pathname.startsWith('/r/')&&!!document.querySelector('.room')`, 'opens');
	ok('a dropped file opens its table', true);
	await l.shot('u-empty');
	await l.go(BASE);
	await l.until(
		`[...document.querySelectorAll('header li')].some(x=>/^Dropped/.test(x.textContent.trim()))`,
		'listed'
	);
	ok('the lobby lists the room', true);
	const w = await person('who');
	await w.go(`${BASE}/r/${id}`);
	await w.until(`!!document.querySelector('h1')`);
	await soon(
		'no browser-made control on the way in',
		async () => (await w.native()).length === 0,
		() => w.native()
	);
	await w.shot('u-who');
	const e = await person('gone');
	await e.go(`${BASE}/r/zzzzzzzz?as=bob`);
	await e.until(`/no such room/.test(document.body.textContent)`);
	await wait(100);
	await e.shot('u-gone');
});
