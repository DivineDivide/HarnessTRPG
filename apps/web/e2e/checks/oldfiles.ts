import ExcelJS from 'exceljs';
import { readFileSync, writeFileSync } from 'node:fs';
import { BASE, make, NO_VISITORS, ok, soon, test, type Person } from '../lib';

const SHOWCASE = readFileSync(new URL('../../worker/testing/showcase.json', import.meta.url));

interface Given {
	name: string;
	mimeType: string;
	buffer: Buffer;
}
const json = (name: string, data: unknown): Given => ({
	name,
	mimeType: 'application/json',
	buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data))
});

/** A card with one formula Excel and the site agree on, one they don't, and three stray cells. */
async function workbook(): Promise<Given> {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet('Card');
	const line = (row: number, label: string, value: ExcelJS.CellValue) => {
		sheet.getCell(`A${row}`).value = label;
		sheet.getCell(`A${row}`).font = { bold: true };
		sheet.getCell(`B${row}`).value = value;
	};
	line(1, 'Might', 3);
	line(2, 'Wits', 4);
	line(3, 'Both', { formula: 'B1+B2', result: 7 } as ExcelJS.CellFormulaValue);
	line(4, 'Twice', { formula: 'B1*2', result: 99 } as ExcelJS.CellFormulaValue);
	for (const [at, n] of [
		['D2', 5],
		['B14', 1],
		['B15', 2]
	] as const)
		sheet.getCell(at).value = n;
	const buffer = Buffer.from(await book.xlsx.writeBuffer());
	return { name: 'Ada.xlsx', mimeType: 'application/octet-stream', buffer };
}

/** Drops a file on what this names, as a mouse would from the desktop. */
const drop = (p: Person, on: string, { name, mimeType, buffer }: Given) =>
	p.js(`(async () => {
		const bytes = Uint8Array.from(atob('${buffer.toString('base64')}'), (c) => c.charCodeAt(0));
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(new File([bytes], ${JSON.stringify(name)}, { type: '${mimeType}' }));
		for (const type of ['dragover', 'drop'])
			document.querySelector(${JSON.stringify(on)})
				.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
	})()`);
// Not a field's own list, which is in the page, closed and empty, before any file is.
const FILE = '[role=dialog]:not([popover])';
const dialog = (p: Person) =>
	p.js(`document.querySelector('${FILE}')?.innerText ?? ''`) as Promise<string>;
const seen = (p: Person) => p.until(`!!document.querySelector('${FILE}')`, 'what it becomes');
const tip = (p: Person) =>
	p.js(`document.querySelector('.tip:popover-open')?.textContent ?? ''`) as Promise<string>;
const names = (p: Person) =>
	p.js(`[...document.querySelectorAll('.tree .thing')].map((e) => e.textContent.trim())`);

test('an old sheet opens as a room, and a workbook joins it', async ({ person }, info) => {
	const g = await person('gm');
	await g.go(BASE);
	await g.until(`document.querySelectorAll('.book').length>2`);

	await drop(g, '.desk', json('Broken.json', { version: 3, clocks: [], templates: [] }));
	await soon(
		'a broken old file is refused with what is wrong',
		async () => /Broken can't be opened: missing templates or characters/.test(await g.toast()),
		() => g.toast()
	);
	await drop(g, '.desk', json('Old table.json', SHOWCASE.toString()));
	await seen(g);
	ok(
		'it says what the old sheet becomes, and that nothing stays behind',
		(await g.lines()).join() === '2 characters,4 tables,2 Moves from buttons,1 clock,1 template',
		await g.lines()
	);
	ok('with controls of the site’s own', !(await g.native()).length, await g.native());
	await g.shot('becomes');
	await g.key('Escape');
	ok('Escape puts it away', !(await dialog(g)));

	// All by keyboard: Tab goes from the cross to the button that opens it.
	const chooser = g.page.waitForEvent('filechooser');
	await g.js(
		`[...document.querySelectorAll('.top button')].find((b)=>b.textContent.trim()==='Open a file').focus()`
	);
	await g.key('Enter');
	await (await chooser).setFiles(json('Old table.json', SHOWCASE.toString()));
	await seen(g);
	for (const key of ['Tab', 'Tab', 'Enter']) await g.key(key);
	await g.until(`!!document.querySelector('.tree')`, 'the room');
	await soon(
		'Mira and Bram are in it, each with a Move',
		async () => (await names(g)).filter((n: string) => n === 'Drink potion').length === 2,
		() => names(g)
	);
	await g.click('.tree .thing|Mira', 2);
	await g.until(`!!document.querySelector('.window [role=tablist], .window .tabs')`, 'her tabs');
	await g.click('.window .tabs button|Sheet');
	await soon(
		'her sheet shows what she had, each in its old place',
		() =>
			g.js(`(() => {
				const at = (text) => [...document.querySelectorAll('.window [data-box]')]
					.find((e) => e.textContent.includes(text))?.getBoundingClientRect();
				const [hp, potion, defense] = ['HP', 'Drink potion', 'Defense'].map(at);
				return hp && potion && defense && potion.x === hp.x && potion.y > hp.y && defense.x > potion.x;
			})()`),
		() => g.js(`document.querySelector('.window')?.innerText`)
	);
	const hp = `[...document.querySelectorAll('.window [data-box]')].find((e)=>e.textContent.startsWith('HP'))`;
	ok('7 of 12 HP', (await g.js(`${hp}.querySelector('input').value`)) === '7');
	await g.shot('mira');

	// Her sheet as a picture.
	await g.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await g.js(`new MutationObserver(() => {
		const sheet = document.querySelector('body > [inert] > article');
		if (sheet) window.drawn = { text: sheet.innerText, w: sheet.offsetWidth, h: sheet.offsetHeight };
	}).observe(document.body, { childList: true, subtree: true, attributes: true })`);
	await g.click('.side button|Copy as picture');
	await soon(
		'the picture is copied',
		() => g.has('.side button|Copied'),
		() => g.toast()
	);
	const { text, w, h } = await g.js(`window.drawn`);
	const values = [
		'Start here',
		'Try these',
		'Sheet',
		'7 / 12',
		'Poison',
		'Burns till dawn',
		'Fifty feet'
	];
	ok(
		'it has every tab and every value',
		values.every((x) => text.includes(x)),
		text
	);
	const copied = await g.js(`(async () => {
		const [item] = await navigator.clipboard.read();
		const blob = await item.getType('image/png');
		const { width, height } = await createImageBitmap(blob);
		const bytes = new Uint8Array(await blob.arrayBuffer());
		return { width, height, png: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')) };
	})()`);
	ok('at double size', copied.width === w * 2 && copied.height === h * 2, [copied.width, w, h]);
	if (process.env.SHOTS) writeFileSync(info.outputPath('copied.png'), copied.png, 'base64');
	await g.js(`navigator.clipboard.write = () => Promise.reject(new Error('refused'))`);
	const saved = g.page.waitForEvent('download');
	await soon('the button is ready again', () => g.has('.side button|Copy as picture'));
	await g.click('.side button|Copy as picture');
	ok('or saved where the browser refuses', (await saved).suggestedFilename() === 'Mira.png');

	// Its button and its clock play the old rules.
	const latest = async () => (await g.log())[0] ?? '';
	const [cur, qty] = ['(\\d+)', 'Inventory Healing potion: Qty 2 → 1'];
	await g.click('.window [aria-label="Use Drink potion"]');
	const drunk = async () =>
		new RegExp(`Drink potion · Mira: HP 7/12 → ${cur}/12, ${qty} \\(1d6=(\\d)\\)$`).exec(
			await latest()
		);
	await soon(
		'Drink potion heals what it rolled, for one potion',
		async () => {
			const m = await drunk();
			return !!m && Number(m[1]) === 7 + Number(m[2]);
		},
		latest
	);
	const healed = Number((await drunk())![1]);
	await g.click('.clocks [aria-label="Turn: Next"]');
	await soon(
		'and Next takes a point and a turn of the poison',
		async () =>
			(await latest()).endsWith(
				`Turn 1 → 2 · Mira: HP ${healed}/12 → ${healed - 1}/12, Statuses Poison: Left 3 → 2`
			),
		latest
	);

	// A workbook, dropped on the open room.
	const before = await names(g);
	await drop(g, '.playground', await workbook());
	await seen(g);
	const card = await dialog(g);
	ok(
		'the formulas stand beside what Excel saved',
		/B4[^]*=Might \* 2|B4[^]*Might/.test(card),
		card
	);
	ok('one that differs is said first', /1 of 2 formulas differ from Excel/.test(card), card);
	ok('the cells left over are named', /3 cells no field took: /.test(card), card);
	await g.shot('workbook');
	await g.click('[role=dialog] button|Add');
	await g.settled();
	await soon('Ada is in the room', async () => (await names(g)).includes('Ada'));
	ok(
		'as one line in the log',
		/adds Ada from a file to Old table$/.test((await g.log())[0]),
		await g.log()
	);
	await g.shot('added');
	await g.click('.side button[aria-label="Take back your last change"]');
	await g.settled();
	await soon(
		'and one step takes all of it back',
		async () => JSON.stringify(await names(g)) === JSON.stringify(before),
		() => names(g)
	);
	await drop(g, '.playground', { ...json('Fake.xlsx', 'no workbook'), name: 'Fake.xlsx' });
	await soon(
		'a file that is no workbook is refused',
		async () => /Fake.xlsx can't be opened: it is no Excel workbook/.test(await g.toast()),
		() => g.toast()
	);
});

/** Rook, whom Bob will play, a Cultist only the GM sees, and a Butler with a secret. */
const CELLAR = {
	format: 2,
	dice: 'DiceBot',
	room: {
		id: 'room',
		kind: 'room',
		name: 'Cellar',
		fields: [{ id: 'turn', label: 'Turn', kind: 'clock', value: 4 }],
		holds: [
			{
				id: 'rook',
				kind: 'character',
				name: 'Rook',
				fields: [
					{ id: 'hp', label: 'HP', kind: 'number', value: 5 },
					{
						id: 'fear',
						label: 'Fear',
						kind: 'number',
						value: 1,
						rules: [
							{ id: 'a', when: { tick: 'room!turn' }, then: ['@fear += 1'] },
							{ id: 'b', when: { tick: 'room!turn' }, then: ['@fear += @{cult!hp}'] }
						]
					},
					{ id: 'odds', label: 'Odds', kind: 'formula', formula: '{GM}IF(@{cult!hp} > @hp, 0, 1)' }
				]
			},
			{
				id: 'cult',
				kind: 'character',
				name: 'Cultist',
				seen: 'gm',
				fields: [{ id: 'hp', label: 'HP', kind: 'number', value: 73411 }]
			},
			{
				kind: 'character',
				name: 'Butler',
				fields: [
					{ label: 'Age', kind: 'number', value: 60 },
					{ label: 'Truth', kind: 'text', value: 'Poisoner', showIf: '{GM}@{cult!hp} = 0' }
				]
			}
		]
	}
};

test('files between rooms carry only what their bringer may', async ({ person }) => {
	const id = await make('carol', { file: JSON.stringify(CELLAR) });
	const [g, b] = [await person('gm'), await person('bob')];
	await g.go(`${BASE}/r/${id}?as=carol`);
	await b.go(`${BASE}/r/${id}?as=bob`);
	for (const p of [g, b]) await p.until(`document.querySelectorAll('.tree .thing').length>2`);
	await g.click('.tree .thing|Rook');
	await soon(
		'Bob has joined',
		async () => (await g.js(`document.body.innerText`)).includes('Bob'),
		async () => ''
	);
	await g.choose('Owner', 'Bob');
	await g.settled();
	const cultist = JSON.parse(g.frames.find((f) => f.includes('"full"'))!).view.things.find(
		(t: { name: string }) => t.name === 'Cultist'
	).id as string;

	const file = (p: Person) => p.saves(() => p.click('.side button|Export file'));
	await b.click('.tree .thing|Cellar');
	const { text: room } = await file(b);
	const leaks = ['Cultist', cultist, '73411', 'Truth', 'Poisoner'].filter((x) => room.includes(x));
	ok('Bob’s export has nothing in it that is hidden from him', !leaks.length, leaks);
	const [rook, butler] = JSON.parse(room).room.holds;
	ok('and what he sees', rook.name === 'Rook' && butler.fields[0].value === 60, room);
	ok('with the one rule he may know', rook.fields[1].rules.length === 1, rook.fields[1]);

	// A file by hand, that says the GM wrote its formula.
	const spy = json('Spy.json', {
		format: 2,
		thing: {
			kind: 'item',
			name: 'Spyglass',
			fields: [{ label: 'Sees', kind: 'formula', formula: `{GM}@{${cultist}!hp}` }]
		}
	});
	await drop(b, '.playground', spy);
	await seen(b);
	ok('it goes to his own character', (await b.picked('Add it to')) === 'Rook');
	await b.click('[role=dialog] .select');
	const places = await b.js(
		`[...document.querySelectorAll('.list:popover-open [role=option]')].map((o)=>o.textContent.trim())`
	);
	ok('and nowhere that isn’t his', places.join() === 'Rook', places);
	await b.key('Escape');
	ok('Escape closed the list, not the file', !!(await dialog(b)));
	await b.click('[role=dialog] button|Add');
	await b.settled();
	await soon(
		'its formula reads nothing',
		async () => /Sees\s*#REF!/.test(await b.js(`document.querySelector('.playground').innerText`)),
		() => b.js(`document.querySelector('.playground').innerText`)
	);
	ok('and the number never reached his page', !b.frames.some((f) => f.includes('73411')));
	await b.shot('spy');

	// One thing goes to another room, by a phone.
	await b.click('.tree .thing|Rook');
	const alone = await file(b);
	const other = await make('bob', { system: 'empty' });
	const p = await person('phone', { w: 390, h: 760, mobile: true });
	await p.go(`${BASE}/r/${other}?as=bob`);
	await p.until(`!!document.querySelector('.side button')`);
	await p.tap('.side button[aria-label="Show the detail"]');
	const chooser = p.page.waitForEvent('filechooser');
	await p.tap('.side button|Add a file');
	await (
		await chooser
	).setFiles({
		name: alone.name,
		mimeType: 'application/octet-stream',
		buffer: alone.bytes
	});
	await seen(p);
	ok(
		'it says that its clock comes along',
		(await p.lines()).join() === '1 character!,1 item!,1 clock',
		await p.lines()
	);
	await p.tap('[data-part=character] .one');
	await soon(
		'and which formulas read what was hidden from him',
		async () => /Odds on Rook names something that isn’t here/.test(await dialog(p)),
		() => dialog(p)
	);
	ok('but not what that was', !/Cultist|73411/.test(await dialog(p)));
	ok(
		'the page is no wider than the phone',
		await p.js(`document.documentElement.scrollWidth <= 390`)
	);
	await p.shot('phone');
	await p.tap('[role=dialog] button|Add');
	await p.settled();
	await soon(
		'Rook stands in the other room, his window open',
		async () => /Rook[^]*HP/.test(await p.js(`document.querySelector('.window')?.innerText ?? ''`)),
		() => p.js(`document.body.innerText`)
	);
	await p.shot('phone-added');

	// Someone with nothing of their own here.
	const d = await person('dave');
	await d.go(`${BASE}/r/${id}?as=dave`);
	await d.until(`document.querySelectorAll('.tree .thing').length>2`);
	await drop(d, '.playground', spy);
	await seen(d);
	ok('who may add nowhere is told so', /Ask the GM/.test(await dialog(d)), await dialog(d));
	ok(
		'and can’t',
		await d.js(
			`[...document.querySelectorAll('[role=dialog] .btn')].find((b)=>b.textContent.trim()==='Add').disabled`
		)
	);
});

const PNG =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const tabs = [{ id: 'main', name: 'Main' }];
const at = { tab: 'main', box: { x: 0, y: 0, w: 240, h: 240 } };
const drawn = json('Drawn.json', {
	version: 3,
	clocks: [],
	templates: [],
	log: [{ id: 'l', at: 1, text: 'Ivy sings' }],
	characters: [
		{
			id: 'ivy',
			name: 'Ivy',
			tabs,
			fields: [
				{ id: 'face', label: 'Picture', kind: 'image', ...at },
				{ id: 'songs', label: 'Songs', kind: 'entries', ...at }
			],
			values: { face: PNG, songs: [{ name: 'Lark', text: 'High and long' }] }
		}
	]
});

test('pictures of an old file, and files that are none', async ({ person }) => {
	const g = await person('gm');
	await g.go(BASE);
	await g.until(`document.querySelectorAll('.book').length>2`);

	// Someone who may send no pictures hears of it before the room is made.
	await g.page.route('**/api/pictures*', (route) =>
		route.fulfill({ status: 403, json: { said: 'Sign in to send pictures, or use an address.' } })
	);
	await drop(g, '.desk', drawn);
	await seen(g);
	ok(
		'it counts the note and the picture, and marks where something stays behind',
		(await g.lines()).join() === '1 character,1 note!,1 picture,Also in the file!',
		await g.lines()
	);
	await g.hover('[data-part=rest] .one');
	await soon(
		'a mark says what when pointed at',
		async () => /What stays behind\s+The log\./.test(await tip(g)),
		() => tip(g)
	);
	await g.click('[data-part=note] .one');
	ok('and when pressed', /Songs on Ivy: each entry/.test(await dialog(g)), await dialog(g));
	await g.shot('left');
	await g.click('[role=dialog] button|Open room');
	await soon(
		'a picture that can’t be sent stays behind, with the reason',
		async () => /1 picture\. Sign in to send pictures/.test(await dialog(g)),
		() => dialog(g)
	);
	ok('and no room is made yet', !(await g.has('.tree')));
	await g.page.unroute('**/api/pictures*');
	await g.click('[role=dialog] button|Cancel');

	await drop(g, '.desk', drawn);
	await seen(g);
	await g.click('[role=dialog] button|Open room');
	await g.until(`!!document.querySelector('.tree')`, 'the room');
	const full = g.frames.find((f) => f.includes('"full"'))!;
	ok(
		'one that can is kept by the site',
		/"\/api\/pictures\/[0-9a-f]{64}\.\w+"/.test(full) && !full.includes('data:'),
		full.slice(0, 600)
	);

	const refused = async (file: Given, why: RegExp) => {
		await drop(g, '.playground', file);
		await soon(
			`${file.name} is refused`,
			async () => why.test(await g.toast()),
			() => g.toast()
		);
	};
	const thing = (more: object) => ({ format: 2, thing: { kind: 'item', name: 'It', ...more } });
	const many = Array.from({ length: 1200 }, () => ({ kind: 'item', name: 'Coin' }));
	await refused(json('Words.json', 'hello'), /Words\.json can't be opened: it isn't JSON/);
	await refused(
		json('Kind.json', thing({ kind: 'dragon' })),
		/the thing has the wrong kind: dragon/
	);
	await refused(json('Many.json', thing({ holds: many })), /is past 1000 things/);
	await refused(
		{ name: 'Face.png', mimeType: 'image/png', buffer: Buffer.from(PNG.split(',')[1], 'base64') },
		/Face\.png can't be opened: it is a picture, for a picture field/
	);
	const text = { fields: { Text: 'x'.repeat(19_000) } };
	const heavy = Array.from({ length: 60 }, () => ({ kind: 'note', name: 'Long', ...text }));
	await drop(g, '.playground', json('Heavy.json', thing({ holds: heavy })));
	await seen(g);
	await g.click('[role=dialog] button|Add');
	await soon(
		'one past the size of a message is refused here, before the room would shut the page out',
		async () => /too much to add/.test(await g.toast()),
		() => g.toast()
	);
	ok('and the page is still in the room', (await names(g)).includes('Ivy'));

	await g.go(BASE);
	await g.until(`document.querySelectorAll('.book').length>2`);
	await drop(g, '.desk', json('It.json', thing({})));
	await soon(
		'a file of one thing makes no room',
		async () => /This file holds one thing: open a room and add it there/.test(await g.toast()),
		() => g.toast()
	);
	await drop(g, '.desk', await workbook());
	await seen(g);
	await g.click('[role=dialog] button|Open room');
	await g.until(`!!document.querySelector('.tree')`, 'the room');
	await soon(
		'a workbook opens as a room with its character',
		async () => (await names(g)).join() === 'Ada,Ada',
		() => names(g)
	);
});

test('someone trying a room brings a file to it', async ({ person }) => {
	test.skip(!!NO_VISITORS, NO_VISITORS);
	const v = await person('visitor');
	await v.go(BASE);
	await v.until(`!!document.querySelector('#me')`);
	await v.choose('You are', 'Signed out');
	await v.click('button|Try a room');
	await v.until(`!!document.querySelector('.tree')`, 'the room', 15000);
	await drop(v, '.playground', drawn);
	await seen(v);
	await v.click('[role=dialog] button|Add');
	await soon(
		'the site takes no picture of a guest, and they hear why',
		async () => /1 picture\. Sign in to send pictures/.test(await dialog(v)),
		() => dialog(v)
	);
	ok('and nothing is added yet', !(await names(v)).includes('Ivy'));
	await v.click('[role=dialog] .btn.main');
	await soon(
		'a second press adds the rest',
		async () => (await names(v)).includes('Ivy') && !(await dialog(v)),
		async () => `${await names(v)}\n${await dialog(v)}`
	);
	await v.go(BASE);
	await v.until(`!!document.querySelector('.desk')`);
	await drop(v, '.desk', json('Old table.json', SHOWCASE.toString()));
	await seen(v);
	await v.click('[role=dialog] button|Open room');
	await soon(
		'a room that stays is for someone signed in',
		async () => /Sign in to make a room that stays/.test((await dialog(v)) + (await v.toast())),
		async () => (await dialog(v)) + (await v.toast())
	);
});
