import { BASE, make, soon, test, wait, type At } from '../lib';

test('a room on a phone', async ({ person }) => {
	const id = await make('alice', { system: 'mill-creek' });
	const p = await person('phone', { w: 390, h: 780, mobile: true });
	await p.go(`${BASE}/r/${id}?as=alice`);
	await p.until(`!!document.querySelector('.window')`);
	await soon(
		'a window fills the middle',
		async () =>
			(await p.js(
				`(()=>{const r=document.querySelector('.window').getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join()})()`
			)) === '44,0,302,780'
	);
	await p.shot('p1');

	// A token drags by finger at once.
	const map = await p.js(
		`(()=>{const r=document.querySelector('.map').getBoundingClientRect();return [r.x,r.y]})()`
	);
	const c = (x, y): At => [map[0] + x * 48 + 24, map[1] + y * 48 + 24];
	await p.touch(c(2, 4), c(4, 6));
	await soon(
		'a finger drags a token',
		async () =>
			(await p.js(
				`(()=>{const m=document.querySelector('.map').getBoundingClientRect(),t=[...document.querySelectorAll('.map .thing')].find(x=>x.dataset.tip.startsWith('Alice (')).getBoundingClientRect();return [Math.floor((t.x-m.x)/48),Math.floor((t.y-m.y)/48)].join()})()`
			)) === '4,6'
	);
	await p.tap('[aria-label="Show the tree"]');
	await p.settled();
	await p.shot('p2');
	await p.js(
		`document.querySelector('.tree').style.height='300px';document.querySelector('.tree').style.flex='none'`
	);
	const row = await p.at('.tree .thing|Backpack');
	await p.touch(row, [row[0], row[1] - 100], 0);
	await p.settled();
	await soon(
		'a quick swipe scrolls the tree and moves nothing',
		async () =>
			(await p.js(`document.querySelector('.tree').scrollTop`)) > 30 &&
			!(await p.log().catch(() => [])).some((l) => /moves/.test(l)),
		() => p.js(`document.querySelector('.tree').scrollTop`)
	);
	await p.js(
		`document.querySelector('.tree').style='';document.querySelector('.tree').scrollTop=0`
	);
	const rope = await p.at('.tree .thing|Rope'),
		bob = await p.at('.tree .thing|Bob');
	await p.touch(rope, bob, 450);
	await soon('hold, then drag: the Rope goes to Bob', () =>
		p.js(
			`(()=>{const r=[...document.querySelectorAll('.tree > .row')].map(l=>l.textContent.trim());return r.indexOf('Rope')<r.indexOf('Cultist')&&r.indexOf('Rope')>r.indexOf('Bob')})()`
		)
	);
	await p.tap('.tree .thing|Bob');
	await p.settled();
	await soon('a tap opens Bob and folds the tree away', () =>
		p.js(`!!document.querySelector('.window[aria-label=Bob]')&&!document.querySelector('.tree')`)
	);
	await p.shot('p3');
	await p.tap('.window[aria-label=Bob] [aria-label="Roll Fight"]');
	await p.until(`!!document.querySelector('.passing')`);
	await soon(
		'the roll shows over the playground',
		async () =>
			/Fight: \(1D100<=45\)/.test(
				await p.js(`document.querySelector('.passing [role=status]')?.textContent`)
			),
		() => p.js(`document.querySelector('.passing [role=status]')?.textContent`)
	);
	await p.shot('p4');
	await p.tap('[aria-label="Show the detail"]');
	await p.settled();
	await p.shot('p5');
	await soon(
		'no sideways scroll',
		async () => (await p.js('document.documentElement.scrollWidth')) === 390
	);
	const q = await person('small', { w: 720, h: 700, dark: true });
	await q.go(`${BASE}/r/${id}?as=alice`);
	await q.until(`!!document.querySelector('.window')`);
	await wait(200);
	await q.shot('p6');
	await soon(
		'no sideways scroll at 720',
		async () => (await q.js('document.documentElement.scrollWidth')) === 720
	);
	const d = await person('dark', { dark: true });
	await d.go(`${BASE}/r/${id}?as=alice`);
	await d.until(`!!document.querySelector('.window')`);
	await d.click('.tree .thing|Alice', 2);
	await d.settled();
	await d.shot('p7');
});
