import { BASE, make, ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;

/** A table field as a file has it: columns by kind, and rows of cells in their order. */
const tableOf = (id: string, label: string, columns: object, rows: unknown[][] = [], more = {}) => {
	const names = Object.entries(columns);
	return {
		...{ id, label, kind: 'table' },
		columns: names.map(([name, c]) => ({
			id: name.toLowerCase(),
			name,
			...(typeof c === 'string' ? { kind: c } : c)
		})),
		value: rows.map((cells, i) => ({
			id: `${id}-${i}`,
			cells: Object.fromEntries(cells.map((v, j) => [names[j][0].toLowerCase(), v]))
		})),
		...more
	};
};
const WEAPONS = 'store1!weapons';
const number = (id: string, label: string, value: number) => ({ id, label, kind: 'number', value });
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		kind: 'room',
		name: 'Armoury',
		holds: [
			{
				...{ id: 'ada001', kind: 'character', name: 'Ada', open: 'all' },
				fields: [
					tableOf('kit', 'Kit', { Name: 'text', Damage: 'number' }, [], { from: `{GM}${WEAPONS}` })
				]
			},
			{
				...{ id: 'bo0001', kind: 'character', name: 'Bo', open: 'all' },
				fields: [
					tableOf('kit', 'Kit', { Name: 'text', Damage: 'number', Note: 'text' }, [], {
						from: `{GM}${WEAPONS}`
					})
				]
			},
			{
				...{ id: 'chest1', kind: 'item', name: 'Chest', open: 'all', owner: 'gm' },
				fields: [
					number('trap', 'Trap', 60606),
					tableOf(
						'loot',
						'Loot',
						{
							Name: 'text',
							Known: 'text',
							Curse: { kind: 'text', showIf: '{GM}@known="yes"' },
							Peril: { kind: 'formula', formula: '@{store1!secret}+1' }
						},
						[
							['Ring', 'yes', 'cold hands'],
							['Cup', 'no', 'endless thirst']
						]
					)
				]
			},
			{
				...{ id: 'store1', kind: 'note', name: 'Smithy', seen: 'gm' },
				fields: [
					number('secret', 'Secret', 70707),
					tableOf('weapons', 'Weapons', { Name: 'text', Damage: 'number', Price: 'number' }, [
						['Longbow', 80801, 90901],
						...Array.from({ length: 60 }, (_, i) => [`Knife ${i + 1}`, 3, 90902])
					])
				]
			}
		]
	}
};

const wide = { Name: 'text', Damage: 'number', Uses: 'resource', Kind: 'text', Notes: 'text' };
const on = (y: number) => ({ pages: true, tab: 'main', box: { x: 0, y, w: 800, h: 300 } });
const items = Array.from({ length: 30 }, (_, i) => [`Item ${i + 1}`, i]);
const cards = tableOf('cards', 'Cards', { Name: 'text', Damage: 'number' }, items, on(320));
const boxes = [
	{ x: 0, y: 0, w: 160, h: 56 },
	{ x: 0, y: 64, w: 80, h: 56 }
];
const sheet = {
	format: 2,
	dice: 'DiceBot',
	room: {
		kind: 'room',
		name: 'Hall',
		holds: [
			{
				...{ kind: 'item', name: 'Rack', tabs: [{ id: 'main', name: 'Main' }] },
				fields: [
					tableOf('list', 'List', { Name: 'text', Damage: 'number' }, items, on(0)),
					{ ...cards, cards: true, columns: cards.columns.map((c, i) => ({ ...c, box: boxes[i] })) }
				]
			},
			{
				...{ kind: 'item', name: 'Bag' },
				fields: [tableOf('goods', 'Goods', wide, [['Rope'], ['Lamp'], ['Oil']])]
			}
		]
	}
};

/** A detail's field, and a table's cell by its row and column, as the page draws them. */
const field = (label: string) =>
	`[...document.querySelectorAll('.detail .field')].find(f=>f.querySelector('label')?.textContent.trim()===${J(label)})`;
const cell = (table: string, row: number, column: string) =>
	`(f=>{const r=f.querySelectorAll('[data-row]')[${row}];
	const heads=[...(r?.querySelector('.pair')?r.querySelectorAll('.pair label'):f.querySelectorAll('th'))];
	return r?.querySelectorAll('.cell')[heads.findIndex(h=>h.textContent.trim()===${J(column)})]})(${field(table)})`;
const said = (e: string) =>
	`(c=>c&&(c.querySelector('textarea')?.value??c.textContent).trim())(${e})`;

/** The room's own socket, to write to by hand, and what it answers. */
const WIRE = `{const W=WebSocket;window.WebSocket=class extends W{constructor(u,...a){super(u,...a);if(String(u).includes('/api/'))window.wire=this}}}`;

async function open(p: Person, id: string, as: string, thing: string) {
	await p.page.addInitScript(WIRE);
	await p.go(`${BASE}/r/${id}?as=${as}`);
	await p.until(`!!document.querySelector('.tree .thing')`);
	await show(p, thing);
}
async function show(p: Person, thing: string) {
	await p.click(`.tree .thing|${thing}`);
	await p.until(`document.querySelector('.side input.name, .side h2.name')`);
}

test('a table that draws on another', async ({ person }) => {
	const id = await make('carol', { file: J(file) });
	const gm = await person('gm', { h: 1000 });
	const alice = await person('alice');
	const bob = await person('bob', { dark: true });
	await open(gm, id, 'carol', 'Smithy');
	await open(alice, id, 'alice', 'Ada');
	await open(bob, id, 'bob', 'Bo');

	const view = JSON.parse(gm.frames.find((f) => f.includes('"full"'))!).view;
	const ids: Record<string, string> = Object.fromEntries(
		view.things.map((t: { name: string; id: string }) => [t.name, t.id])
	);
	/** Sends a message by hand, and gives the reason it is refused with. */
	const byHand = async (p: Person, m: object) => {
		const mid = `hand-${Math.random()}`;
		await p.js(`wire.send(${J(J({ ...m, mid }))})`);
		await soon(
			`${p.name} is answered`,
			async () => p.frames.some((f) => f.includes(mid)),
			() => m
		);
		return JSON.parse(p.frames.find((f) => f.includes(mid))!).error;
	};
	await byHand(gm, { t: 'owner', id: ids.Ada, owner: 'alice' });
	await byHand(gm, { t: 'owner', id: ids.Bo, owner: 'bob' });
	for (const p of [alice, bob]) await p.until(`!!document.querySelector('.detail form')`);

	// Each finds Longbow in what the GM's table offers, one by mouse and one by keys.
	for (const p of [alice, bob]) {
		await p.unroll('Kit');
		await p.click('.detail .btn|Add from a list');
		await p.until(`document.querySelectorAll('.panel [role=option]').length===50`);
		ok(
			`${p.name} is told that there is more`,
			(await p.js(`document.querySelector('.panel p').textContent`)).startsWith('11 more')
		);
		await p.write('longb');
		await p.until(`document.querySelectorAll('.panel [role=option]').length===1`);
		await p.shot('add-from');
		if (p === alice) await p.click('.panel [role=option]');
		else await p.key('Enter');
		await p.until(`${said(cell('Kit', 0, 'Name'))}==='Longbow'`);
	}
	ok(
		'its damage came along',
		(await bob.js(said(cell('Kit', 0, 'Damage')))) === '80801',
		await bob.js(said(cell('Kit', 0, 'Damage')))
	);
	ok(
		'and is not his to type in',
		await bob.js(`!${cell('Kit', 0, 'Damage')}.querySelector('textarea')`)
	);

	// The GM changes it once, and it changes on both sheets.
	const typeIn = async (p: Person, table: string, row: number, column: string, text: string) => {
		await p.click(await p.place(`${cell(table, row, column)}.querySelector('textarea')`));
		await p.key('ControlOrMeta+a');
		await p.write(text);
		await p.key('Enter');
	};
	await gm.unroll('Weapons');
	await gm.settled();
	const before = bob.frames.length;
	await typeIn(gm, 'Weapons', 0, 'Damage', '80809');
	for (const p of [alice, bob])
		await soon(
			`${p.name} has the new damage`,
			async () => (await p.js(said(cell('Kit', 0, 'Damage')))) === '80809'
		);
	await gm.settled();
	const heard = bob.frames.slice(before).filter((f) => f.includes('"log":[{'));
	ok('no log line tells Bob of the Smithy', !heard.length, heard);
	await gm.shot('weapons');

	// What Bob's page was sent, from its first message on.
	const all = bob.frames.join('\n');
	const smithy = { thing: ids.Smithy, name: 'Smithy', table: 'Weapons', column: 'Price' };
	for (const [what, words] of Object.entries({ ...smithy, price: '9090', secret: '70707' }))
		ok(`Bob was never sent the Smithy's ${what}`, !all.includes(words));
	await show(bob, 'Chest');
	await bob.until(`!!${field('Loot')}`);
	const loot = JSON.parse(bob.frames.find((f) => f.includes('"full"'))!)
		.view.things.find((t: { name: string }) => t.name === 'Chest')
		.fields.find((f: { label: string }) => f.label === 'Loot');
	ok('a cell whose condition holds is there', loot.value[0].cells.curse === 'cold hands');
	ok(
		'one whose condition does not is as if nobody ever typed it',
		J(Object.keys(loot.value[1].cells)) === '["name","known","peril"]' && !('off' in loot.value[1]),
		loot.value[1]
	);
	ok('nor is it anywhere else', !all.includes('endless thirst') && !all.includes('showIf'));
	ok('a formula that reads something hidden says so', loot.value[0].cells.peril === '#REF!');

	// Nor is what the GM is only just typing into a cell that hides from him.
	await show(gm, 'Chest');
	await gm.until(`!!${field('Loot')}`);
	const curse = `${cell('Loot', 1, 'Curse')}.querySelector('textarea')`;
	await gm.click(await gm.place(curse));
	await gm.write('whispers');
	await bob.quiet();
	ok('Bob is not told what is typed there', !bob.frames.some((f) => f.includes('whispers')));
	await gm.key('Escape');
	await show(gm, 'Smithy');
	await gm.until(`!!${field('Weapons')}`);
	await gm.unroll('Weapons');

	// Bob's own, by keys alone: a row typed, moved up, taken back.
	await show(bob, 'Bo');
	await bob.until(`!!${field('Kit')}`);
	await bob.type('[aria-label="New row in Kit"]', 'Rope');
	await bob.until(`${said(cell('Kit', 1, 'Name'))}==='Rope'`);
	await bob.js(`document.querySelectorAll('.detail .handle')[1].focus()`);
	await bob.key('ArrowUp');
	await bob.until(`${said(cell('Kit', 0, 'Name'))}==='Rope'`);
	await soon('the moved row keeps the focus', () =>
		bob.js(`document.activeElement.getAttribute('aria-label')==='Row Rope'`)
	);
	ok('the log names the row', (await bob.log())[0].includes('Rope moved in Kit'), await bob.log());
	await bob.key('Enter');
	await bob.click('.menu:popover-open [role=menuitem]|Remove');
	await bob.until(`document.querySelectorAll('.detail [data-row]').length===1`);
	await bob.click('[aria-label="Take back your last change"]');
	await bob.until(`document.querySelectorAll('.detail [data-row]').length===2`);

	// He stops following, and the next change passes him by.
	await bob.js(`document.querySelectorAll('.detail .handle')[1].focus()`);
	await bob.key('Enter');
	await bob.click('.menu:popover-open [role=menuitem]|Stop following its source');
	await bob.until(`!!${cell('Kit', 1, 'Damage')}?.querySelector('textarea')`);
	await typeIn(gm, 'Weapons', 0, 'Damage', '80805');
	await soon(
		'Alice still follows',
		async () => (await alice.js(said(cell('Kit', 0, 'Damage')))) === '80805'
	);
	ok('Bob does not', (await bob.js(said(cell('Kit', 1, 'Damage')))) === '80809');

	// Written by hand, each is refused with a reason and changes nothing.
	const kit = { id: ids.Bo, field: 'kit' };
	const row = JSON.parse(
		await bob.js(
			`J=JSON.stringify([...document.querySelectorAll('.detail [data-row]')].map(e=>e.dataset.row))`
		)
	)[0];
	const wrong: Record<string, object> = {
		'a row that is not there': { t: 'cell', ...kit, row: 'none', column: 'note', text: 'x' },
		'a column that is not there': { t: 'cell', ...kit, row, column: 'none', text: 'x' },
		'a link that is not there': { t: 'takeRow', ...kit, row: 'none' },
		'a source he may not see': { t: 'drawFrom', ...kit, from: `${ids.Smithy}!weapons` },
		'a huge text': { t: 'cell', ...kit, row, column: 'note', text: 'x'.repeat(30_000) },
		'a negative place': { t: 'moveRow', ...kit, row, to: -1 },
		"someone else's sheet": { t: 'addRow', id: ids.Ada, field: 'kit', text: 'Mine' }
	};
	for (const [what, m] of Object.entries(wrong)) {
		const why = await byHand(bob, m);
		ok(`${what} is refused with a reason`, typeof why === 'object' && why.p, why);
	}
	ok(
		'Ada holds what she did',
		(await alice.js(`document.querySelectorAll('.detail [data-row]').length`)) === 1
	);
	for (const p of [gm, alice, bob])
		ok(`${p.name}: no control of the browser's`, !(await p.native()).length, await p.native());
});

test('a table is set up, laid out as cards and flipped', async ({ person }) => {
	const id = await make('carol', { file: J(file) });
	const gm = await person('gm', { h: 1000 });
	await open(gm, id, 'carol', 'Chest');

	// A ready-made table, and a formula column that reads its own row.
	await gm.click(await gm.place(`document.querySelector('[aria-label="New field\\'s name"]')`));
	await gm.write('Statuses');
	await gm.click(await gm.place(`[...document.querySelectorAll('.detail form .select')].at(-1)`));
	await gm.click('.list:popover-open [role=option]|Table');
	await gm.click('[aria-label="New field\'s name"]');
	await gm.key('Enter');
	await gm.click('.settings .btn|Statuses');
	const heads = `[...document.querySelectorAll('.settings li input')].map(x=>x.value).join()`;
	await gm.until(`${heads}==='Name,Stacks,Left'`);
	for (const [i, name] of ['Poison', 'Bleeding', 'Haste'].entries()) {
		await gm.type('[aria-label="New row in Statuses"]', name);
		// Each row pushes the box for the next one down, and could do so under the click.
		await gm.until(`${said(cell('Statuses', i, 'Name'))}==='${name}'`);
	}
	await gm.type('[aria-label="New column in Statuses"]', 'Total');
	await gm.until(`${heads}==='Name,Stacks,Left,Total'`);
	await gm.click('[aria-label="Settings of Total"]');
	await gm.choose('Holds', 'Formula');
	// By its name, since until the room answers the first such box is another's, Shown if.
	const box = `[...document.querySelectorAll('.more label')].find(l=>l.textContent.trim()==='Formula')?.control`;
	await gm.click(await gm.place(box));
	await gm.write('=Stacks*2+1');
	await gm.key('Enter');
	// Its answer changes how tall the settings are, and so where the cell is.
	await gm.settled();
	const stacks = await gm.place(`${cell('Statuses', 1, 'Stacks')}.querySelector('textarea')`);
	await gm.click(stacks);
	await gm.write('4');
	await gm.key('Enter');
	await gm.until(`${said(cell('Statuses', 1, 'Total'))}==='9'`);
	await gm.shot('statuses');
	await gm.click('[aria-label="Move Total forward"]');
	await gm.until(`${heads}==='Name,Stacks,Total,Left'`);

	// A choice from another table fills the row it is picked in.
	await gm.click('[aria-label="Settings of Total"]');
	await gm.click('[aria-label="Settings of Left"]');
	await gm.choose('Holds', 'Choice from a list');
	await gm.choose('Choices from', 'Smithy: Weapons');
	await gm.click(await gm.place(`${cell('Statuses', 2, 'Left')}?.querySelector('.pick')`));
	await gm.until(`document.querySelectorAll('.panel [role=option]').length===50`);
	await gm.write('knife 60');
	await gm.until(`document.querySelectorAll('.panel [role=option]').length===1`);
	await gm.key('Enter');
	await soon(
		'a choice fills its row',
		async () => (await gm.js(said(cell('Statuses', 2, 'Name')))) === 'Knife 60'
	);

	// One sample card says how all are laid out.
	await gm.click('.settings .btn|Cards');
	await gm.until(
		`document.querySelectorAll('.detail .card').length===3 || document.querySelectorAll('.detail .list li').length===3`
	);
	const part = '[aria-label="Stacks on the card"]';
	const place = () => gm.js(`document.querySelector('${part.replaceAll('"', '\\"')}').style.top`);
	const top = parseFloat(await place());
	await gm.js(`document.querySelector('${part}').focus()`);
	await gm.key('ArrowDown');
	await soon('a column moves on the card by its keys', async () => parseFloat(await place()) > top);
	await gm.settled();
	await gm.shot('cards');
	await gm.click('.settings .btn|Cards');
});

test('a sheet with tables, on a screen and on a phone', async ({ person }) => {
	const id = await make('carol', { file: J(sheet) });
	const gm = await person('gm', { h: 1000 });
	await open(gm, id, 'carol', 'Rack');
	await gm.click('.tree .thing|Rack', 2);
	const W = '.window[aria-label=Rack]';
	const table = (n: number) => `document.querySelectorAll('${W} .table')[${n}]`;
	const names = (n: number) =>
		gm.js(
			`[...${table(n)}.querySelectorAll('[data-row]')].map(r=>r.querySelector('textarea').value).join()`
		) as Promise<string>;
	await gm.until(`${table(1)}?.querySelector('.pages')`);

	// Whole rows that fit their box, and the next ones on the next page.
	const first = await names(0);
	const many = first.split(',').length;
	ok('a page holds the first rows', first.startsWith('Item 1,Item 2') && many < 30, first);
	ok(
		'none of them is cut off',
		await gm.js(`(b=>b.scrollHeight<=b.clientHeight+1)(${table(0)}.closest('.content'))`)
	);
	await gm.click(await gm.place(`${table(0)}.querySelector('[aria-label="Next page"]')`));
	await soon('the next page goes on where it ended', async () =>
		(await names(0)).startsWith(`Item ${many + 1},`)
	);
	await gm.key('PageUp');
	await soon('a key flips back', async () => (await names(0)) === first);
	await gm.shot('sheet');
	const grip = (name: string) =>
		gm.place(`${table(0)}.querySelector('[aria-label="Row ${name}"]')`);
	const above = await grip('Item 1');
	await gm.drag(await grip('Item 3'), [above[0], above[1] - 12]);
	await soon('a row is dragged by its handle', async () =>
		(await names(0)).startsWith('Item 3,Item 1,Item 2')
	);

	// Every card is laid out as the others are.
	const spots = await gm.js(
		`[...${table(1)}.querySelectorAll('.card')].map(c=>[...c.querySelectorAll('.spot')].map(s=>s.style.cssText).join())`
	);
	ok('cards are all laid out alike', spots.length > 2 && new Set(spots).size === 1, spots);

	// On a phone a wide table is read down, and the page never scrolls sideways.
	const p = await person('phone', { w: 390, h: 780, mobile: true });
	await p.page.addInitScript(WIRE);
	await p.go(`${BASE}/r/${id}?as=carol`);
	await p.tap('[aria-label="Show the tree"]');
	await p.tap('.tree .thing|Bag');
	await p.until(`document.querySelectorAll('.window .list [data-row]').length===3`);
	const rows = () =>
		p.js(
			`[...document.querySelectorAll('.window [data-row]')].map(r=>r.querySelector('textarea').value).join()`
		);
	ok(
		'nothing is wider than the phone',
		await p.js(
			`document.documentElement.scrollWidth<=390&&[...document.querySelectorAll('.window .table, .window .table *')].every(e=>e.getBoundingClientRect().right<=347)`
		)
	);
	await p.shot('phone');
	await p.tap('.window [aria-label="Row Rope"]');
	await p.tap('.menu:popover-open [role=menuitem]|Move down');
	await soon(
		'a finger moves a row by its menu',
		async () => (await rows()) === 'Lamp,Rope,Oil',
		rows
	);
	const from = await p.at('.window [aria-label="Row Rope"]');
	const to = await p.at('.window [aria-label="Row Lamp"]');
	await p.touch(from, [to[0], to[1] - 30], 450);
	await soon(
		'or rests on its handle, then drags it',
		async () => (await rows()) === 'Rope,Lamp,Oil',
		rows
	);
	await p.tap('.window [aria-label="New row in Goods"]');
	await p.write('Tent');
	await p.key('Enter');
	await soon('and adds one', async () => (await rows()) === 'Rope,Lamp,Oil,Tent', rows);
	ok('no control of the browser’s', !(await p.native()).length, await p.native());
});
