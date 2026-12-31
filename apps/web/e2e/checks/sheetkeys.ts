import { BASE, make, ok, soon, test, type At, type Person } from '../lib';

const field = (id: string, label: string, kind: string, value: unknown, more = {}) => ({
	...{ id, label, kind, value },
	...more
});
const box = (x: number, y: number, w = 240, h = 88) => ({ x, y, w, h });
const FILE = {
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ kind: 'room', name: 'Table' },
		holds: [
			{
				...{ kind: 'character', name: 'Ada' },
				tabs: [
					{ id: 'main', name: 'Main' },
					{ id: 'gear', name: 'Gear' }
				],
				fields: [
					field('hp', 'HP', 'resource', { cur: 9, max: 9 }, { tab: 'main', box: box(0, 0) }),
					field('job', 'Job', 'text', 'Librarian', { tab: 'main', box: box(900, 700) }),
					field('gold', 'Gold', 'number', 3, { tab: 'gear', box: box(0, 0) })
				]
			},
			{
				...{ kind: 'character', name: 'Ben' },
				fields: [field('str', 'STR', 'number', 3), field('dex', 'DEX', 'number', 4)]
			}
		]
	}
};

const W = (name: string) => `.window[aria-label="${name}"]`;
const ARRANGES = ['Arrange this sheet: E', 'Finish arranging: E'];
const ZOOMS = [
	'Zoom in: +',
	'Zoom in: =',
	'Zoom out: -',
	'See the whole tab: Shift+1',
	"See the sheet's corner at 100%: Shift+0"
];

const enter = async (p: Person, room: string, as: string) => {
	await p.go(`${BASE}/r/${room}?as=${as}`);
	await p.until(`!!document.querySelector('.playground')`, 'joins');
};
const laying = (p: Person, name: string) => p.has(`${W(name)} .stage.laying`);
/** What ? says of these keys, the list being closed again after. */
const listed = async (p: Person) => {
	await p.key('?');
	await p.until(`!!document.querySelector('[role=dialog] dl')`, 'the list of keys');
	const all: string[] = await p.js(
		`[...document.querySelectorAll('[role=dialog] dt')].map(e=>e.textContent+': '+e.nextElementSibling.textContent.replace('⇧','Shift+'))`
	);
	await p.shot(`keys-${all.length}`);
	await p.key('?');
	await p.until(`!document.querySelector('[role=dialog]')`, 'the list closes');
	return all.filter((x) => /zoom|arrang|whole tab|corner/i.test(x));
};
const lists = async (p: Person, what: string, want: string[]) => {
	const all = await listed(p);
	ok(what, all.sort().join() === [...want].sort().join(), all);
};
/** The zoom shown, and where the sheet's own 0,0 is in its window: all there is to a view. */
const view = (p: Person, name: string): Promise<string> =>
	p.js(
		`(()=>{const w=document.querySelector('${W(name)}'),s=w.querySelector('.stage').getBoundingClientRect(),o=w.querySelector('.world').getBoundingClientRect();return w.querySelector('.zoom').innerText.trim()+' at '+[o.x-s.x,o.y-s.y].map(Math.round)})()`
	);
/** A key as another keyboard sends it: its place, and the sign it has there. */
const pressed = (p: Person, key: string, code: string) =>
	p.js(
		`document.body.dispatchEvent(new KeyboardEvent('keydown',${JSON.stringify({ key, code, shiftKey: true, bubbles: true, cancelable: true })}))`
	);

test('a sheet is arranged and zoomed by key', async ({ person }) => {
	const room = await make('carol', { file: JSON.stringify(FILE) });
	const [g, p] = await Promise.all([person('gm', { w: 1500, h: 900 }), person('player')]);
	await Promise.all([enter(g, room, 'carol'), enter(p, room, 'bob')]);

	// E, on a sheet nobody has arranged.
	await lists(g, 'with no window open, none of the keys is listed', []);
	await g.click('.tree .thing|Ben', 2);
	await p.click('.tree .thing|Ben', 2);
	await g.until(`!!document.querySelector('${W('Ben')} [aria-label=Arrange]')`, 'Arrange');
	await lists(g, 'a sheet in one column is there to arrange, not to zoom', [ARRANGES[0]]);
	await g.key('e');
	await soon('E starts Arrange', () => laying(g, 'Ben'));
	await lists(g, 'now E ends it, and the sheet can be zoomed', [...ZOOMS, ARRANGES[1]]);
	const str = `${W('Ben')} .box[data-box=str]`;
	const [x, y] = await g.at(str);
	await g.drag([x, y], [x + 80, y + 40]);
	await g.settled();
	await g.key('e');
	await soon('E again ends it', async () => !(await laying(g, 'Ben')) && (await g.has(str)));
	await p.until(`document.querySelector('${str}')?.style.left==='80px'`, 'arranged for the player');
	ok('and what was arranged stays, for the player too', true);

	// The player only looks.
	await p.key('e');
	await p.settled();
	ok('E gives a player no Arrange', !(await laying(p, 'Ben')) && !(await p.has('.done')));
	await lists(p, 'who hears only of the zoom', ZOOMS);
	await p.key('Shift+Digit0');
	await p.key('=');
	await soon('which is theirs too', async () => (await view(p, 'Ben')).startsWith('125%'));

	// The zoom, by key as by its buttons.
	await g.click('.tree .thing|Ada', 2);
	await g.until(`!!document.querySelector('${W('Ada')} .zoom')`, 'Ada');
	const button = (name: string) => g.click(`${W('Ada')} .zoom [aria-label="${name}"]`);
	const same = async (what: string, want: string) =>
		soon(
			what,
			async () => (await view(g, 'Ada')) === want,
			async () => [want, await view(g, 'Ada')]
		);
	const ben = await view(g, 'Ben');
	await g.key('Shift+Digit0');
	await same("Shift+0 shows the sheet's corner at 100%", '100% at 16,16');
	await g.shot('corner');
	await button('Zoom in');
	const nearer = await view(g, 'Ada');
	for (const plus of ['Shift+Equal', 'Equal', 'NumpadAdd']) {
		await g.key('Shift+Digit0');
		await g.key(plus);
		await same(`${plus} zooms in as the button does`, nearer);
	}
	await g.key('Shift+Digit0');
	await button('Zoom out');
	const farther = await view(g, 'Ada');
	await g.key('Shift+Digit0');
	await g.key('Minus');
	await same('- zooms out as the button does', farther);
	await button('See the whole tab');
	const whole = await view(g, 'Ada');
	await g.key('Shift+Digit0');
	await g.key('Shift+Digit1');
	await same('Shift+1 shows the whole tab as the button does', whole);
	ok('each of them being another view', new Set([nearer, farther, whole]).size === 3, [
		...[nearer, farther, whole]
	]);
	await g.shot('whole');

	// Shift and a digit goes by the key's place, and ? by its sign.
	await pressed(g, '=', 'Digit0');
	await same('Shift+0 goes home where it types =', '100% at 16,16');
	await pressed(g, '1', 'Digit1');
	await same('Shift+1 fits where it types 1', whole);
	await pressed(g, '?', 'Digit6');
	await soon('? is found where it is Shift+6', () => g.has('[role=dialog] dl'));
	await g.key('Escape');
	const tab = () => g.js(`document.querySelector('${W('Ada')} .tab.at').textContent.trim()`);
	await g.key('2');
	await soon('2 shows the second tab', async () => (await tab()) === 'Gear');
	await g.key('1');
	await soon('and 1 the first', async () => (await tab()) === 'Main');
	await same('which kept its view', whole);

	// Two sheets open: the one in front answers.
	ok('the sheet behind has not moved', (await view(g, 'Ben')) === ben, [ben, await view(g, 'Ben')]);
	await g.key('e');
	await soon('E arranges the one in front', () => laying(g, 'Ada'));
	ok('and not the one behind', !(await laying(g, 'Ben')));
	await g.key('e');
	await g.click('.tree .thing|Ben', 2);
	await g.key('Shift+Digit0');
	await g.key('+');
	await soon('brought forward, the other one answers', async () =>
		(await view(g, 'Ben')).startsWith('125%')
	);
	await same('and the first is left as it was', whole);

	// In a text box a letter is a letter.
	await g.click('.tree .thing|Ada', 2);
	await g.key('Shift+Digit1');
	const text = `document.activeElement.value??''`;
	await g.click(`${W('Ada')} .box[data-box=job] .value`);
	await g.until(`/Librarian/.test(${text})`, 'the box');
	await g.key('End');
	for (const k of ['e', '+', '-', '=', 'Shift+Digit1', 'Shift+Digit0']) await g.key(k);
	ok('in a text box they are typed', (await g.js(text)) === 'Librariane+-=!)', await g.js(text));
	ok('and nothing else', !(await laying(g, 'Ada')) && (await view(g, 'Ada')) === whole);
	await g.js(`document.activeElement.blur()`);

	// At a phone's width there is no Arrange by key.
	await g.size(390, 844);
	await g.until(`!!document.querySelector('${W('Ada')} .column')`, 'one column');
	await g.key('e');
	await g.settled();
	ok('at a phone’s width E does nothing', !(await laying(g, 'Ada')));
	await g.click('[aria-label="Show the detail"]');
	await lists(g, 'and none of the keys is listed', []);
});

/** What has the focus, how much of it is out of its stage, and how far the browser scrolled that. */
const FOCUS = `(async()=>{
	for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
	const e = document.activeElement, stage = document.querySelector('.stage');
	const [s, r, z] = [stage, e, stage.querySelector('.zoom')].map((x) => x.getBoundingClientRect());
	return {
		on: !e.closest('.world') ? '' : e.closest('.box').dataset.box + ' ' + (e.ariaLabel ?? e.tagName),
		out: Math.round(Math.max(0, s.top - r.top, s.left - r.left, r.bottom - s.bottom, r.right - s.right)),
		scrolled: [stage.scrollLeft, stage.scrollTop].join(),
		zoom: [s.right - z.right, s.bottom - z.bottom].join()
	};
})()`;

test('Tab moves a sheet to what it reaches', async ({ person }) => {
	const number = (id: string, x: number, y: number) =>
		field(id, id.toUpperCase(), 'number', 3, { tab: 'main', box: box(x, y) });
	const tall = {
		...{ kind: 'character', name: 'Ada', tabs: [{ id: 'main', name: 'Main' }] },
		fields: [
			...Array.from({ length: 12 }, (_, i) => number(`n${i}`, 0, i * 100)),
			number('far', 900, 600)
		]
	};
	const file = { format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'Table', holds: [tall] } };
	const room = await make('carol', { file: JSON.stringify(file) });
	const g = await person('gm');
	await enter(g, room, 'carol');
	await g.click('.tree .thing|Ada', 2);
	await g.until(`!!document.querySelector('.stage .zoom')`, 'Ada');
	await g.key('Shift+Digit0');

	const corner = (await g.js(FOCUS)).zoom;
	/** Presses a key until the focus has been through the sheet, and says what of it was wrong. */
	const through = async (keys: string) => {
		const [on, wrong]: [string[], object[]] = [[], []];
		for (let i = 0; i < 80; i++) {
			await g.key(keys);
			const now = await g.js(FOCUS);
			if (!now.on && on.length) break;
			if (!now.on) continue;
			on.push(now.on.split(' ')[0]);
			if (now.out || now.scrolled !== '0,0' || now.zoom !== corner) wrong.push(now);
		}
		return { boxes: new Set(on).size, last: on.at(-1), wrong };
	};
	const close = `document.querySelector('${W('Ada')} [data-close]')`;

	await g.js(`${close}.focus()`);
	const down = await through('Tab');
	ok('Tab reaches every box', down.boxes === 13 && down.last === 'n11', down);
	ok('and brings each control into sight, by moving the sheet', !down.wrong.length, down.wrong);
	await g.shot('tab-down');
	const up = await through('Shift+Tab');
	ok('Shift+Tab goes all the way back', up.boxes === 13 && up.last === 'n0', up);
	ok('and brings each into sight too', !up.wrong.length, up.wrong);
	await g.shot('tab-up');

	// The browser's own search scrolls to what it finds, as this does.
	const far = '.box[data-box=far]';
	await g.js(`document.querySelector('${far}').scrollIntoView()`);
	const found = await g.js(FOCUS);
	ok('what the browser scrolls to is brought in the same way', found.scrolled === '0,0', found);
	ok('and the zoom stays there too', found.zoom === corner, found);
	const inside = `((s,r)=>r.left>=s.left&&r.right<=s.right&&r.top>=s.top&&r.bottom<=s.bottom)(...['.stage','${far}'].map((x)=>document.querySelector(x).getBoundingClientRect()))`;
	ok('in sight', await g.js(inside));
	await g.key('Shift+Digit0');

	// By hand it moves as it did.
	const at = async () => (await view(g, 'Ada')).split(' at ')[1].split(',').map(Number);
	const moves = async (what: string, by: At, does: () => Promise<unknown>) => {
		const [x, y] = await at();
		await does();
		const want = `${x + by[0]},${y + by[1]}`;
		await soon(
			what,
			async () => `${await at()}` === want,
			async () => [want, await at()]
		);
		const { scrolled, zoom } = await g.js(FOCUS);
		ok(`${what}, and the zoom stays`, scrolled === '0,0' && zoom === corner, [scrolled, zoom]);
	};
	const stays = async (what: string, does: () => Promise<unknown>) => {
		const was = await view(g, 'Ada');
		await does();
		await g.js(FOCUS);
		const now = await view(g, 'Ada');
		ok(what, now === was, [was, now]);
	};
	const [x, y] = await g.at('.stage', 0.8);
	const wheel = async (by: number) => {
		await g.hover([x, y]);
		await g.page.mouse.wheel(0, by);
	};
	await moves('the wheel moves it down', [0, -120], () => wheel(120));
	await moves('and up', [0, 120], () => wheel(-120));
	await moves('a drag moves it', [40, -30], () => g.drag([x, y], [x + 40, y - 30]));

	// Moving a number while it is pressed would select its text.
	const over: number = await g.js(
		`((r,s)=>Math.round(r.top+r.height/2-s.top))(...['.box[data-box=n0] input','.stage'].map((x)=>document.querySelector(x).getBoundingClientRect()))`
	);
	await moves('a number is half above the edge', [0, -over], () => wheel(over));
	const [left, top] = await g.js(
		`((r)=>[r.left+r.width/2,r.bottom-4])(document.querySelector('.box[data-box=n0] input').getBoundingClientRect())`
	);
	await stays('what is pressed stays under the pointer', async () => {
		await g.page.mouse.move(left, top);
		await g.page.mouse.down();
	});
	ok('and has the focus', (await g.js(FOCUS)).on === 'n0 INPUT');
	await g.page.mouse.up();

	// The same while it is arranged, where Tab goes from box to box.
	await g.js(`document.activeElement.blur()`);
	await g.key('Shift+Digit0');
	await g.key('e');
	await soon('it is being arranged', () => laying(g, 'Ada'));
	await g.js(`${close}.focus()`);
	const boxes = await through('Tab');
	ok('arranging, Tab reaches every box', boxes.boxes === 13, boxes);
	ok('and brings each into sight', !boxes.wrong.length, boxes.wrong);
	const back = await through('Shift+Tab');
	ok('and Shift+Tab does', back.boxes === 13 && !back.wrong.length, back);
	await moves('arranging, the wheel moves the sheet', [0, -120], () => wheel(120));
	const [bx, by] = await g.at('.box[data-box=n2]');
	await stays('a box is dragged, and not the sheet', () => g.drag([bx, by], [bx + 80, by + 40]));
	const n2 = `(({left,top})=>left+' '+top)(document.querySelector('.box[data-box=n2]').style)`;
	await soon(
		'and lands where it is let go',
		async () => (await g.js(n2)) === '80px 240px',
		() => g.js(n2)
	);
	await g.shot('tab-arranged');
});

test('a tap on a number half in sight does not move the sheet', async ({ person }) => {
	const all = Array.from({ length: 12 }, (_, i) =>
		field(`n${i}`, `N${i}`, 'number', 3, { tab: 'main', box: box(0, i * 100) })
	);
	const ada = { kind: 'character', name: 'Ada', tabs: [{ id: 'main', name: 'Main' }], fields: all };
	const file = { format: 2, dice: 'DiceBot', room: { kind: 'room', name: 'Table', holds: [ada] } };
	const room = await make('carol', { file: JSON.stringify(file) });
	// Not a phone, where a sheet is a column that the browser scrolls.
	const p = await person('tablet', { w: 1100, h: 780, mobile: true });
	await enter(p, room, 'carol');
	for (let n = 0; n < 2; n++) await p.tap('.tree .thing|Ada');
	await p.until(`!!document.querySelector('.stage .box[data-box=n0] input')`, 'Ada');
	const rects = () =>
		p.js(
			`['.stage','.box[data-box=n0] input'].map((x)=>document.querySelector(x).getBoundingClientRect()).map((r)=>[r.left+r.width/2,r.top,r.bottom])`
		);
	const [[x, top, bottom], [, high, low]] = await rects();
	// Beside the boxes: from one of them a finger moves nothing.
	const from: At = [x - 140, bottom - 60];
	await p.touch(from, [from[0], from[1] - ((high + low) / 2 - top)]);
	const [[, edge], [at, above, below]] = await rects();
	ok('its number is half above the edge', above < edge && below > edge + 4, [edge, above, below]);
	const was = await view(p, 'Ada');
	await p.touch([at, below - 4], [at, below - 4]);
	await soon('a tap gives it the focus', async () => (await p.js(FOCUS)).on === 'n0 INPUT');
	ok('and leaves the sheet where it was', (await view(p, 'Ada')) === was, was);
});
