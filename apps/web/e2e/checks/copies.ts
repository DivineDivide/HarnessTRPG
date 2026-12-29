import { BASE, make, ok, soon, test, type Person } from '../lib';

const item = (name: string) => ({ kind: 'item', name });
const holds = [
	{
		...{ kind: 'character', name: 'Ada' },
		holds: [
			{
				...{ kind: 'backpack', name: 'Pack' },
				holds: [
					{ ...item('Rope'), fields: { Picture: '' } },
					item('Lamp'),
					{ ...item('Curse'), seen: 'gm' },
					{ kind: 'backpack', name: 'Pouch' },
					item('Coin')
				]
			}
		]
	},
	{ kind: 'character', name: 'Ben', holds: [item('Bow')] }
];
const FILE = { format: 1, dice: 'DiceBot', room: { kind: 'room', name: 'Camp', holds } };

const W = '.window[aria-label="Pack"]';
const row = (name: string) => `.tree .thing|${name}`;
const icon = (name: string) => `${W} .grid .thing|${name}`;
const order = (p: Person): Promise<string> =>
	p.js(`[...document.querySelectorAll('${W} .grid .thing .name')].map((e)=>e.textContent).join()`);
/** The tree as names, each with a dot for every layer it is in. */
const tree = (p: Person): Promise<string> =>
	p.js(
		`[...document.querySelectorAll('.tree > .row')].map((e)=>'.'.repeat(e.style.getPropertyValue('--depth'))+e.querySelector('.name').textContent).join(' ')`
	);
const shows = (p: Person, what: string, read: (p: Person) => Promise<string>, want: string) =>
	soon(
		`${p.name}: ${what}`,
		async () => (await read(p)) === want,
		() => read(p)
	);

test('things are copied by key, put in order by hand, and given an icon', async ({ person }) => {
	const room = await make('carol', { file: JSON.stringify(FILE) });
	const [gm, bob] = await Promise.all([person('gm'), person('bob', { dark: true })]);
	await Promise.all([gm.go(`${BASE}/r/${room}?as=carol`), bob.go(`${BASE}/r/${room}?as=bob`)]);
	await Promise.all([gm, bob].map((p) => p.until(`!!document.querySelector('.playground')`)));
	// Ada is Bob's to play.
	const ada = await gm.js(
		`[...document.querySelectorAll('.tree .thing')].find((e)=>/Ada/.test(e.textContent)).dataset.drop`
	);
	const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/rooms/${room}/ws?as=carol`);
	await new Promise<unknown>((r) => (ws.onopen = r));
	ws.send(JSON.stringify({ mid: 'his', t: 'owner', id: ada, owner: 'bob' }));
	await new Promise<void>((r) => (ws.onmessage = (e) => /"ack"/.test(e.data) && r()));
	ws.close();

	// Order, by hand.
	await bob.click(row('Pack'), 2);
	await gm.click(row('Pack'), 2);
	await shows(bob, 'the backpack as it came', order, 'Rope,Lamp,Pouch,Coin');
	await bob.drag(icon('Coin'), await bob.at(icon('Rope'), 0.2, 0.5), async () => {
		ok('a line shows where it goes', await bob.has(`${W} .thing.before`));
		await bob.shot('between');
	});
	await shows(bob, 'dropped before the first', order, 'Coin,Rope,Lamp,Pouch');
	await shows(gm, 'for the GM too', order, 'Coin,Rope,Lamp,Curse,Pouch');
	await bob.drag(icon('Rope'), await bob.at(icon('Lamp'), 0.8, 0.5));
	await shows(bob, 'dropped after another', order, 'Coin,Lamp,Rope,Pouch');
	await bob.drag(icon('Coin'), await bob.at(icon('Lamp'), 0.5, 0.5));
	await bob.settled();
	ok('no item takes in another here', !/\.{4}\w/.test(await tree(bob)), await tree(bob));
	await bob.click(icon('Rope'));
	await bob.key('ArrowLeft');
	await bob.settled();
	await bob.key('ArrowLeft');
	await shows(bob, 'and by the arrows, twice', async (p) => (await order(p)).split(',')[0], 'Rope');
	ok('nobody is told of what is hidden', !bob.frames.some((f) => f.includes('Curse')));
	await bob.drag(icon('Coin'), await bob.at(icon('Pouch'), 0.5, 0.5));
	await shows(bob, 'a backpack takes it in', order, 'Rope,Lamp,Pouch');
	await shows(
		gm,
		'as the GM sees',
		tree,
		'Camp .Ada ..Pack ...Rope ...Lamp ...Curse ...Pouch ....Coin .Ben ..Bow'
	);

	// An icon.
	await gm.click(row('Rope'));
	const pick = '.pane [aria-label="Choose an icon for Picture"]';
	await gm.click(pick);
	await soon('every icon is drawn', () =>
		gm.js(
			`(()=>{const all=[...document.querySelectorAll('.pane [popover]:popover-open img')];return all.length===15&&all.every((e)=>e.complete&&e.naturalWidth>0)})()`
		)
	);
	await gm.shot('icons');
	ok('no browser-made control', !(await gm.native()).length, await gm.native());
	await gm.click('.pane [popover]:popover-open [aria-label="Key"]');
	const drawn = `document.querySelector('${W} .grid img')?.getAttribute('src')`;
	await soon(
		'the icon picked shows for Bob',
		async () => (await bob.js(drawn)) === '/icons/key.svg'
	);

	// Copies, the keyboard being where the icon was picked.
	await gm.key('ControlOrMeta+c');
	await soon('it says what is copied', async () => /Copied Rope/.test(await gm.toast()));
	await gm.click(row('Ben'));
	await gm.key('ControlOrMeta+v');
	await shows(
		gm,
		'pasted into Ben',
		async (p) => (await tree(p)).split(' .Ben ')[1],
		'..Bow ..Rope'
	);
	await gm.key('ControlOrMeta+v');
	await shows(
		gm,
		'and once more',
		async (p) => (await tree(p)).split(' .Ben ')[1],
		'..Bow ..Rope ..Rope'
	);
	await gm.settled();
	await gm.shot('pasted');
	await gm.click(row('Ada'));
	await gm.key('ControlOrMeta+c');
	await gm.key('ControlOrMeta+v');
	await gm.settled();
	const adas = (p: Person) =>
		tree(p).then((x) => String(x.split(' .Ada ..Pack ...Rope').length - 1));
	await shows(gm, 'a character is copied with all it holds, beside it', adas, '2');
	await gm.key('ControlOrMeta+z');
	await shows(gm, 'and taken back as one', adas, '1');

	// What isn't theirs.
	await bob.click(row('Bow'));
	await bob.key('ControlOrMeta+c');
	await soon('a player copies only their own', async () => /isn't yours/.test(await bob.toast()));

	// Letters in a box are the box's.
	await gm.settled();
	const before = await tree(gm);
	await gm.click('.pane input.name');
	await gm.key('ControlOrMeta+v');
	await gm.settled();
	ok('in a text box they paste no thing', (await tree(gm)) === before, await tree(gm));
});

test('a finger puts a backpack in order', async ({ person }) => {
	const room = await make('carol', { file: JSON.stringify(FILE) });
	const p = await person('phone', { w: 390, mobile: true });
	await p.go(`${BASE}/r/${room}?as=carol`);
	await p.until(`!!document.querySelector('.playground')`);
	await p.click('[aria-label="Show the tree"]');
	await p.click(row('Pack'), 2);
	await shows(p, 'open', order, 'Rope,Lamp,Curse,Pouch,Coin');
	await p.touch(await p.at(icon('Lamp')), await p.at(icon('Rope'), 0.2, 0.5), 400);
	await shows(p, 'held, then dragged', order, 'Lamp,Rope,Curse,Pouch,Coin');
	await p.shot('phone');
});
