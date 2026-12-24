import { readFileSync } from 'node:fs';
import { BASE, make, ok, soon, test, wait, type Person } from '../lib';

test('files, chess and a full room', async ({ person }) => {
	// Chess: anyone moves pieces, and a taken one goes to the box.
	const id = await make('alice', { system: 'chess' });
	const a = await person('white'),
		c = await person('black');
	for (const [p, n] of [
		[a, 'alice'],
		[c, 'bob']
	] as [Person, string][]) {
		await p.go(`${BASE}/r/${id}?as=${n}`);
		await p.until(`document.querySelectorAll('.map .thing').length===32`);
	}
	const sq = (p, s) =>
		p.js(
			`(()=>{const m=document.querySelector('.map').getBoundingClientRect();return [m.x+${'abcdefgh'.indexOf(s[0])}*48+24,m.y+${8 - s[1]}*48+24]})()`
		);
	const mv = async (p, x, y) => p.drag(await sq(p, x), await sq(p, y));
	const on = (p, s) =>
		p.js(
			`(()=>{const m=document.querySelector('.map').getBoundingClientRect();return [...document.querySelectorAll('.map .thing')].filter(t=>{const r=t.getBoundingClientRect();return Math.floor((r.x-m.x)/48)===${'abcdefgh'.indexOf(s[0])}&&Math.floor((r.y-m.y)/48)===${8 - s[1]}}).map(t=>t.textContent.trim()).join('')})()`
		);
	await mv(a, 'e2', 'e4');
	await wait(100);
	await mv(c, 'd7', 'd5');
	await wait(100);
	await mv(a, 'e4', 'd5');
	await c.until(`true`);
	await wait(150);
	await soon(
		'white takes on d5, seen by black',
		async () => [...(await on(c, 'd5'))].sort().join('') === '♙♟',
		() => on(c, 'd5')
	);
	await c.shot('c1');
	await c.js(`[...document.querySelectorAll('.tree .thing')].at(-1).scrollIntoView()`);
	await c.drag('.tree .thing|♟ d7', '.tree .thing|Taken');
	await c.settled();
	await soon(
		'black boxes the taken pawn',
		async () => (await on(a, 'd5')) === '♙',
		() => on(a, 'd5')
	);
	await a.shot('c2');

	// Export, then open the file as another person.
	const saved = a.page.waitForEvent('download');
	await a.click('.tree .thing|Chess');
	await a.click('.side button|Export file');
	const path = await (await saved).path();
	const file = readFileSync(path, 'utf8');
	ok(
		'the export is readable JSON',
		JSON.parse(file).room.holds.length === 2 && file.includes('\n\t')
	);
	const h = await person('home');
	await h.go(BASE);
	await h.until(`document.querySelectorAll('.book').length>2`);
	const chess = { name: 'Chess.json', mimeType: 'application/json', buffer: Buffer.from(file) };
	await h.page.setInputFiles('input[type=file]', chess);
	await h.until(`document.querySelectorAll('.map .thing').length===31`, 'the file opens');
	ok('the file opens as a new room', true);

	// A full room.
	const big = {
		format: 1,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'Big',
			holds: [
				{
					kind: 'scene',
					name: 'Hall',
					fields: { Columns: 40, Rows: 30 },
					holds: Array.from({ length: 990 }, (_, i) => ({
						kind: 'item',
						name: 'Thing ' + i,
						fields: { Note: 'x'.repeat(60) }
					}))
				}
			]
		}
	};
	const full = await make('alice', { file: JSON.stringify(big) });
	const g = await person('big');
	await g.go(`${BASE}/r/${full}?as=alice`);
	await g.until(`document.querySelectorAll('.map .thing').length===990`, 'big', 15000);
	await g.drag(
		'.map .thing|Thing 3',
		await g.js(
			`(()=>{const m=document.querySelector('.map').getBoundingClientRect();return [m.x+48*3+24,m.y+48*7]})()`
		)
	);
	await g.click('.tree .thing|Hall');
	for (let i = 0; i < 9; i++)
		await g.js(
			`[...document.querySelectorAll('.add button')].find(b=>b.textContent.trim()==='Item').click()`
		);
	await g.until(`!!document.querySelector('[role=alert]')`, 'the full-room message', 15000);
	await soon(
		'past 1000 things it says so',
		async () => /at most 1000/.test(await g.toast()),
		() => g.toast()
	);
});
