import { BASE, make, ok, soon, test, type Person } from '../lib';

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
