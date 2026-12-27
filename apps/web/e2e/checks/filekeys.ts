import { readFileSync } from 'node:fs';
import { BASE, make, ok, soon, test, type Person } from '../lib';

const [SAVE, OPEN] = ['ControlOrMeta+s', 'ControlOrMeta+o'];
const SOON = { timeout: 10_000 };
const file = (name: string, data: object) => ({
	name,
	mimeType: 'application/json',
	buffer: Buffer.from(JSON.stringify(data))
});
const room = (name: string, holds: object[]) => ({
	format: 1,
	dice: 'DiceBot',
	room: { kind: 'room', name, holds }
});

/** Presses ⌘S, and reads the file that comes. */
async function saved(p: Person): Promise<string> {
	const came = p.page.waitForEvent('download', SOON);
	await p.key(SAVE);
	return readFileSync(await (await came).path(), 'utf8');
}
/** Presses ⌘O, and picks a file. */
async function opened(p: Person, given: ReturnType<typeof file>) {
	const chooser = p.page.waitForEvent('filechooser', SOON);
	await p.key(OPEN);
	await (await chooser).setFiles(given);
}
const dialog = (p: Person) =>
	p.js(`document.querySelector('[role=dialog]')?.innerText ?? ''`) as Promise<string>;
const names = (p: Person) =>
	p.js(`[...document.querySelectorAll('.tree .thing')].map((e) => e.textContent.trim())`);
/** What the cursor is in, and the letters around it. */
const typing = (p: Person) =>
	p.js(`(({ tagName, value = '', selectionStart: at, selectionEnd: to }) =>
		[tagName, value.slice(0, at), value.slice(at, to), value.slice(to)].join('|'))(document.activeElement)`);

/** How many pickers a page opened. */
const pickers = new Map<Person, number>();
/** Notes for each ⌘S and ⌘O from now on whether the browser was kept from its own. */
async function watch(p: Person) {
	// Playwright looks for pickers while somebody listens, and starts too slowly for a key.
	p.page.on('filechooser', () => pickers.set(p, (pickers.get(p) ?? 0) + 1));
	await p.js(`window.kept = []; addEventListener('keydown', (e) => {
		if (/^[so]$/.test(e.key)) setTimeout(() => kept.push(e.key + ' ' + e.defaultPrevented));
	}, true)`);
}
async function browserStaysOut(p: Person, where: string) {
	const kept: string[] = await p.js(`kept.splice(0)`);
	ok(
		`the browser’s own Save and Open stay out of ${where}`,
		kept.length && kept.every((x) => x.endsWith('true')),
		kept
	);
}

test('⌘S saves a file and ⌘O opens one, also while typing', async ({ person }) => {
	const ferry = room('Ferry', [
		{
			kind: 'character',
			name: 'Rook',
			fields: { HP: [9, 9] },
			holds: [{ kind: 'note', name: 'Diary', fields: { Text: 'Day one.' } }]
		},
		{ kind: 'note', name: 'Truth', seen: 'gm', fields: { Text: 'The ferryman is dead.' } }
	]);
	const id = await make('carol', { file: JSON.stringify(ferry) });
	const gm = await person('gm'),
		bob = await person('bob');
	await gm.go(`${BASE}/r/${id}?as=carol`);
	await bob.go(`${BASE}/r/${id}?as=bob`);
	for (const p of [gm, bob]) await p.until(`!!document.querySelector('.tree .thing')`);
	await gm.click('.tree .thing|Rook');
	await gm.choose('Owner', 'Bob');
	await gm.settled();

	// A number half typed is in the file, and the cursor stays where it was.
	await watch(bob);
	await bob.click('.tree .thing|Rook', 2);
	await bob.click('.window[aria-label=Rook] .wide input');
	await bob.write('-2');
	const first = await saved(bob);
	ok('⌘S in a text box saves the room', JSON.parse(first).room.name === 'Ferry', first);
	const { value } = JSON.parse(first).room.holds[0].fields[0];
	ok('with what was just typed there', value.cur === 7, value);
	const leaks = [first, ...bob.frames].filter((x) => /Truth|ferryman/.test(x));
	ok('and nothing that is hidden from Bob, there or on his page', !leaks.length, leaks);
	ok('the cursor is still in the box', (await typing(bob)) === 'INPUT|7||', await typing(bob));

	// A note goes on being written.
	await bob.click('.tree .thing|Diary', 2);
	await bob.click('.window[aria-label=Diary] .write');
	await bob.write(' Rain.');
	for (let i = 0; i < 3; i++) await bob.key('ArrowLeft');
	ok('⌘S saves a note as it stands', (await saved(bob)).includes('Day one. Rain.'));
	await bob.write('nb');
	ok(
		'and leaves it open, at the same letter',
		(await typing(bob)) === 'TEXTAREA|Day one. Ranb||in.',
		await typing(bob)
	);
	ok('⌘S again has the rest', (await saved(bob)).includes('Day one. Ranbin.'));
	await gm.click('.tree .thing|Diary', 2);
	await soon(
		'and the GM reads it',
		async () =>
			(await gm.js(`document.querySelector('.window[aria-label=Diary]').innerText`)).includes(
				'Day one. Ranbin.'
			),
		() => gm.js(`document.querySelector('.window[aria-label=Diary]').innerText`)
	);

	// A file is seen before it is added.
	const lamp = file('Lamp.json', { format: 2, thing: { kind: 'item', name: 'Lamp' } });
	await opened(bob, lamp);
	await soon(
		'⌘O shows what is in a file',
		async () => /1 item/.test(await dialog(bob)),
		() => dialog(bob)
	);
	ok('before it is added', !(await names(bob)).includes('Lamp'), await names(bob));
	await bob.shot('seen');
	await bob.key(OPEN);
	ok('⌘S works from there too', (await saved(bob)).includes('Ranbin'));
	ok(
		'but a second file waits for the first',
		pickers.get(bob) === 1 && /1 item/.test(await dialog(bob))
	);
	await bob.click('[role=dialog] button|Add');
	await soon(
		'and Add adds it',
		async () => (await names(bob)).includes('Lamp'),
		() => names(bob)
	);
	await browserStaysOut(bob, 'a room');

	// Both are in the list, and work while it is open.
	await bob.js(`document.activeElement.blur()`);
	await bob.key('?');
	await bob.until(`!!document.querySelector('[role=dialog] dl')`, 'the list');
	const listed: string = await bob.js(
		`[...document.querySelectorAll('[role=dialog] dt')].map((x) => x.textContent + ' ' + x.nextElementSibling.textContent).join('|')`
	);
	ok(
		'the list under ? has both',
		/Add a file (⌘|Ctrl\+)O/.test(listed) && /Export file (⌘|Ctrl\+)S/.test(listed),
		listed
	);
	await bob.shot('list');
	ok('and they work from it', (await saved(bob)).includes('Lamp'));

	// The lobby.
	const l = await person('lobby');
	await l.go(BASE);
	await l.until(`!!document.querySelector('#me')`);
	await l.choose('You are', 'Carol');
	await l.click('[aria-label="More for Ferry"]');
	await l.click('header li button|Rename');
	await watch(l);
	await l.until(`document.activeElement.matches('input')`, 'the cursor in a text box');
	await l.key(SAVE);
	await opened(l, file('Broken.json', { version: 3, clocks: [], templates: [] }));
	await soon(
		'⌘O in the lobby opens a file, also from a text box',
		async () => /Broken can't be opened/.test(await l.toast()),
		() => l.toast()
	);
	await browserStaysOut(l, 'the lobby');
	await opened(l, file('Quay.json', room('Quay', [])));
	await l.until(`location.pathname.startsWith('/r/')&&!!document.querySelector('.tree')`, 'opens');
	ok('and the site’s own opens as a room', true);
});
