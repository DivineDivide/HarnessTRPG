import { BASE, make, ok, soon, test, type Person } from '../lib';

const dialog = (p: Person) =>
	p.js(`document.querySelector('[role=dialog]')?.innerText ?? ''`) as Promise<string>;
const tip = (p: Person) =>
	p.js(`document.querySelector('.tip:popover-open')?.textContent ?? ''`) as Promise<string>;
const lobby = async (p: Person, as: string) => {
	await p.go(BASE);
	await p.until(`!!document.querySelector('#me')`);
	await p.choose('You are', as);
};
const bring = async (p: Person, name: string, buffer: Buffer) => {
	await p.page.setInputFiles('input[type=file]', {
		name,
		mimeType: 'application/octet-stream',
		buffer
	});
	await p.until(`!!document.querySelector('[role=dialog]')`, 'what is in it');
};

test('a room’s file brings its pictures to a site that has none of them', async ({ person }) => {
	/** Pictures that nobody else has sent, as Carol sends them. */
	const send = async () => {
		const colour = `#${Math.random().toString(16).slice(2, 8).padEnd(6, '0')}`;
		const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${colour}"/></svg>`;
		const sent = await fetch(`${BASE}/api/pictures?as=carol`, { method: 'POST', body });
		return (await sent.json()).address as string;
	};
	const [map, face, sail, letter, plot] = [
		await send(),
		await send(),
		await send(),
		await send(),
		await send()
	];
	const picture = (value: string) => [{ label: 'Picture', kind: 'image', value }];
	const id = await make('carol', {
		file: JSON.stringify({
			format: 2,
			dice: 'DiceBot',
			room: {
				kind: 'room',
				name: 'Harbour',
				holds: [
					{
						kind: 'scene',
						name: 'Quay',
						fields: picture(map),
						holds: [
							{
								kind: 'character',
								name: 'Rook',
								at: [1, 1],
								open: 'all',
								fields: [
									...picture(face),
									{
										label: 'Ships',
										kind: 'table',
										columns: [{ id: 'look', name: 'Look', kind: 'image' }],
										value: [{ id: 'gull', cells: { look: sail } }]
									}
								]
							}
						]
					},
					{ kind: 'note', name: 'Letter', open: 'all', fields: { Text: `Come! ![](${letter})` } },
					{ kind: 'note', name: 'Plot', seen: 'gm', fields: picture(plot) }
				]
			}
		})
	});
	const all = [map, face, sail, letter, plot];
	const inZip = (of: string[]) => of.map((a) => a.replace('/api/', '')).sort();

	const gm = await person('gm'),
		bob = await person('bob');
	for (const [p, as] of [
		[gm, 'carol'],
		[bob, 'bob']
	] as const) {
		await p.go(`${BASE}/r/${id}?as=${as}`);
		await p.until(`document.querySelectorAll('.tree .thing').length>2`);
	}
	const whole = await gm.saves(() => gm.key('ControlOrMeta+s'));
	ok('the GM saves one file', whole.name === 'Harbour.trpg', whole.name);
	ok(
		'with each picture of the room in it',
		whole.beside.join() === inZip(all).join(),
		whole.beside
	);
	const his = await bob.saves(() => bob.key('ControlOrMeta+s'));
	ok(
		'a player’s has those he may see, and no other',
		his.beside.join() === inZip([map, face, sail, letter]).join() && !his.text.includes(plot),
		his.beside
	);

	// This site forgets them, as one that never had any.
	for (const a of all) await fetch(`${BASE}${a}?as=carol`, { method: 'DELETE' });
	const there = async () =>
		(await Promise.all(all.map((a) => fetch(BASE + a)))).filter((r) => r.ok).length;
	ok('no picture is left on the site', (await there()) === 0);
	const late = await person('late');
	await late.go(`${BASE}/r/${id}?as=carol`);
	await late.until(`document.querySelectorAll('.tree .thing').length>2`);
	const without = await late.saves(() => late.key('ControlOrMeta+s'));
	ok('a room is saved without them too', !without.beside.length, without.beside);
	await soon(
		'and the GM is told',
		async () => /Saved without 5 pictures/.test(await late.toast()),
		() => late.toast()
	);

	// The room alone, on a phone.
	const kinds = ['1 character', '1 scene', '1 table', '2 notes'];
	const phone = await person('phone', { w: 390, h: 760, mobile: true });
	await lobby(phone, 'Alice');
	await bring(phone, 'data.json', Buffer.from(whole.text));
	ok(
		'a file without its pictures marks that line',
		(await phone.lines()).join() === [...kinds, '0 pictures!'].join(),
		await phone.lines()
	);
	await phone.tap('[data-part=picture] .one');
	ok(
		'which says why when pressed',
		/5 pictures, which are missing from the file/.test(await dialog(phone)),
		await dialog(phone)
	);
	ok('and fits', await phone.js(`document.documentElement.scrollWidth<=390`));
	await phone.shot('phone');

	// The whole file, as someone whose pictures are full, and then as someone with room.
	const alice = await person('alice');
	await lobby(alice, 'Alice');
	await bring(alice, whole.name, whole.bytes);
	const lines = [...kinds, '5 pictures'];
	ok(
		'the whole file says what is in it',
		(await alice.lines()).join() === lines.join(),
		await alice.lines()
	);
	ok('with controls of the site’s own', !(await alice.native()).length, await alice.native());
	await alice.shot('whole');
	await alice.page.route('**/api/pictures*', (route) =>
		route.fulfill({
			status: 413,
			json: { said: 'Your pictures are full. Remove some in the lobby.' }
		})
	);
	await alice.click('[role=dialog] button|Open room');
	await soon(
		'pictures that can’t come mark their line, which opens',
		async () =>
			(await alice.lines()).at(-1) === '5 pictures!' &&
			/5 pictures\. Your pictures are full/.test(await dialog(alice)),
		() => dialog(alice)
	);
	ok('and no room is made yet', !(await alice.has('.tree')));
	await alice.click('[data-part=picture] .one');
	await alice.hover('[role=dialog] h2');
	await alice.hover('[data-part=picture] .one');
	await soon(
		'folded, it says so when pointed at',
		async () => /Your pictures are full/.test(await tip(alice)),
		() => tip(alice)
	);
	await alice.shot('full');
	await alice.page.unroute('**/api/pictures*');
	await alice.click('[role=dialog] button|Cancel');

	await bring(alice, whole.name, whole.bytes);
	await alice.click('[role=dialog] button|Open room');
	await alice.until(`!!document.querySelector('.tree')`, 'the room', 15_000);
	ok('all are on the site again, each where it was', (await there()) === all.length);
	const drawn = (a: string) =>
		alice.js(`(async () => {
		const seen = [...document.querySelectorAll('img, .map, .map *')].some((e) =>
			(e.getAttribute('src') ?? getComputedStyle(e).backgroundImage).includes('${a}'));
		return seen;
	})()`);
	await alice.click('.tree .thing|Quay', 2);
	await soon('the map is drawn', () => drawn(map));
	await soon('with the token on it', () => drawn(face));
	await alice.click('.tree .thing|Letter', 2);
	await soon('and the picture in the letter', () => drawn(letter));
	await alice.shot('opened');
});
