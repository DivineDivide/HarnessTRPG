import { BASE, make, ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;
const NAME = { id: 'name', name: 'Name', kind: 'text' };
const weapons = (names: string[], more: object = {}) => ({
	...{ id: 'weapons', label: 'Weapons', kind: 'table', columns: [{ ...NAME, ...more }] },
	value: names.map((name, i) => ({ id: `w${i}`, cells: { name } }))
});
const text = (id: string, label: string, value: string, more: object = {}) => ({
	...{ id, label, kind: 'text', value },
	...more
});
const at = (y: number, h: number) => ({ tab: 'main', box: { x: 0, y, w: 320, h } });
const LINES = 40;
const tale = Array.from({ length: LINES }, (_, i) => `Line ${i + 1} of the tale.`).join('\n');
const tabs = [{ id: 'main', name: 'Main' }];
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ kind: 'room', name: 'Hall' },
		holds: [
			{
				...{ id: 'ada001', kind: 'character', name: 'Ada', open: 'all' },
				fields: [{ id: 'hp', label: '**HP**', kind: 'number', value: 9 }]
			},
			{
				...{ id: 'bo0001', kind: 'character', name: 'Bo', open: 'all', tabs },
				fields: [
					{ ...{ id: 'arm', label: 'Arm', kind: 'choice', value: '' }, choices: ['Fists'] },
					{ ...weapons(['Knife', 'Sling']), id: 'kit', label: 'Kit' },
					text('says', 'Says', 'I draw {Smithy!Weapons} or {Kit}, by {day|night}.', at(0, 80)),
					text('spy', 'Spy', '{Keeper!Weapons} {keeper1!weapons} {Ghost!Weapons}', at(96, 80)),
					text('tale', 'Tale', `${tale}\n\nThe end, in {Kit}.`, at(192, 200)),
					text('short', 'Short', 'Hello', at(408, 80))
				],
				holds: [
					{
						...{ kind: 'note', name: 'Diary', fields: { Text: tale } },
						spot: { tab: 'main', box: { x: 336, y: 0, w: 320, h: 240 } }
					}
				]
			},
			{
				...{ id: 'smithy', kind: 'note', name: 'Smithy', open: 'all' },
				fields: [weapons(['Longbow', 'Axe, broken'])]
			},
			{
				...{ id: 'keeper1', kind: 'note', name: 'Keeper', seen: 'gm' },
				fields: [weapons(['Sunblade', 'Moonspear'])]
			}
		]
	}
};

const field = (label: string) =>
	`[...document.querySelectorAll('.detail .field')].find(f=>f.querySelector('label')?.textContent.trim()===${J(label)})`;
const box = (label: string) =>
	`[...document.querySelectorAll('.stage .box .field')].find(f=>f.querySelector('label')?.textContent.trim()===${J(label)})`;
const read = (e: string) => `${e}.querySelector('.md').innerText.replace(/\\s+/g,' ').trim()`;

/** What a list offers, once it is opened, and closed again. */
async function offered(p: Person, e: string): Promise<string> {
	await p.click(await p.place(e));
	await p.until(`document.querySelector('.list:popover-open [role=option]')`);
	const all = await p.js(
		`[...document.querySelectorAll('.list:popover-open [role=option]')].map(o=>o.textContent.trim()).join('/')`
	);
	await p.key('Escape');
	return all;
}
const pick = (label: string, n: number) =>
	`${field(label)}?.querySelectorAll('.pick .select')[${n}]`;

async function open(p: Person, id: string, as: string, thing: string) {
	await p.go(`${BASE}/r/${id}?as=${as}`);
	await p.until(`!!document.querySelector('.tree .thing')`);
	await p.click(`.tree .thing|${thing}`);
	await p.until(`document.querySelector('.side input.name, .side h2.name')`);
}

test('lists that come from tables', async ({ person }) => {
	const id = await make('carol', { file: J(file) });
	const gm = await person('gm', { h: 1000 });
	const alice = await person('alice');
	const bob = await person('bob', { h: 1000 });
	await open(gm, id, 'carol', 'Bo');
	await open(alice, id, 'alice', 'Bo');
	await open(bob, id, 'bob', 'Bo');
	await gm.choose('Owner', 'Bob');
	await bob.until(`!!document.querySelector('.detail .pick .select')`);

	// A choice is given a table, by the player and then by the GM.
	await bob.click(`.detail .set|Arm`);
	await bob.choose('Its list from', 'Smithy: Weapons');
	await soon(
		'a choice offers the rows of an open table, whole',
		async () =>
			(await offered(bob, `${field('Arm')}.querySelector('.select')`)) === '—/Longbow/Axe, broken'
	);
	await bob.shot('choice-settings');
	await gm.click('.tree .thing|Smithy');
	await gm.type('.detail .field form input', 'Club');
	await soon('and a row that was just added', async () =>
		(await offered(bob, `${field('Arm')}.querySelector('.select')`)).endsWith('/Club')
	);

	// A list in a text offers them too, and one of its own thing.
	const says = pick('Says', 0);
	const theirs = await offered(bob, says);
	ok('a text offers another’s table', theirs === 'Weapons/Longbow/Axe, broken/Club', theirs);
	ok('and its own', (await offered(bob, pick('Says', 1))) === 'Kit/Knife/Sling');
	ok('beside typed ones', (await offered(bob, pick('Says', 2))) === '…/day/night');
	await bob.click(await bob.place(says));
	await bob.click('.list:popover-open [role=option]|Axe, broken');
	await bob.settled();
	ok('the one picked keeps the focus', await bob.js(`document.activeElement===${pick('Says', 0)}`));
	await soon(
		'and all read it, and where nothing is picked what there is, without braces',
		async () =>
			(await alice.js(read(field('Says')))) === 'I draw Axe, broken or Kit, by day / night.'
	);
	ok(
		'a hidden table reads as one that isn’t there',
		(await alice.js(read(field('Spy')))) === 'Weapons weapons Weapons'
	);
	await bob.page.reload();
	await bob.click('.tree .thing|Bo');
	await bob.until(`!!${says}`);
	ok('it is there after a reload', (await bob.js(`${says}.textContent.trim()`)) === 'Axe, broken');

	// A copied picture says it as a reader's page does, also what is picked from its own table.
	await bob.click(await bob.place(pick('Says', 1)));
	await bob.click('.list:popover-open [role=option]|Knife');
	await bob.settled();
	await bob.js(`new MutationObserver(() => {
		const sheet = document.querySelector('body > [inert] > article');
		if (sheet) window.drawn = sheet.innerText.replace(/\\s+/g, ' ');
	}).observe(document.body, { childList: true, subtree: true })`);
	await bob.click('.detail button|Copy as picture');
	await soon(
		'a copied picture has no braces either',
		() => bob.js(`window.drawn?.includes('I draw Axe, broken or Knife, by day / night.')`),
		() => bob.js(`window.drawn`)
	);

	// What Bob may not see is alike to what isn't there, by name and by id.
	ok(
		'a hidden table offers nothing',
		(await bob.js(read(field('Spy')))) === '{Keeper!Weapons} {keeper1!weapons} {Ghost!Weapons}'
	);
	ok('and draws no list', !(await bob.js(`${field('Spy')}.querySelector('.pick')`)));
	await gm.click('.tree .thing|Bo');
	await gm.until(`!!${pick('Spy', 0)}`);
	ok('but it does the GM', (await offered(gm, pick('Spy', 0))) === 'Weapons/Sunblade/Moonspear');
	const told = () => bob.frames.join('\n');
	ok('nothing of it was sent to Bob', !/Sunblade|Keeper"|"Keeper/.test(told()));
	await gm.click(`.detail .set|Arm`);
	await gm.choose('Its list from', 'Keeper: Weapons');
	await soon(
		'the GM’s own choice of a hidden table offers its names',
		async () =>
			(await offered(bob, `${field('Arm')}.querySelector('.select')`)) === '—/Sunblade/Moonspear'
	);
	const keeper = JSON.parse(gm.frames.find((f) => f.includes('"full"'))!).view.things.find(
		(t: { name: string }) => t.name === 'Keeper'
	).id;
	ok('and not where they are from', !told().includes(keeper));
	ok('which Alice hears nothing of', !/Sunblade/.test(alice.frames.join('\n')));
	await bob.click(`.detail .set|Arm`);
	ok('its settings say so', (await bob.picked('Its list from')) === 'A table you may not see');

	// A name with marks for bold is said without them.
	await gm.click('.tree .thing|Ada');
	await gm.type('.detail .field input', '-3');
	await soon('the log says HP', async () => (await alice.log())[0].includes('Ada: HP 9 → 6'));
	for (const p of [gm, bob])
		ok(`${p.name}: no native controls`, !(await p.native()).length, await p.native());
});

/** What of an element's text can be seen in the box that cuts it off, and whether a line is cut. */
const seen = (e: string) => `(flow=>{
	const box=flow.getBoundingClientRect(), walk=document.createTreeWalker(flow,NodeFilter.SHOW_TEXT);
	let text='', cut=0;
	for(let n;n=walk.nextNode();){
		if(!n.data.trim()||n.parentElement.closest('.list'))continue;
		const r=document.createRange();r.selectNodeContents(n);
		const {left,right,top,bottom}=r.getClientRects()[0];
		if(right<=box.left||left>=box.right)continue;
		text+=n.data.trim()+' ';
		if(top<box.top-1||bottom>box.bottom+1)cut++;
	}
	return {text:text.trim(),cut};
})(${e}.querySelector('.flow'))`;
const pagesOf = (e: string) => `${e}?.querySelector('.pages')`;

/** Reads a box page by page, as `next` turns them. */
async function readThrough(p: Person, e: string, next: () => Promise<unknown>) {
	const all: string[] = [];
	let cut = 0;
	const count = Number((await p.js(`${pagesOf(e)}.innerText`)).split('of')[1]);
	for (let n = 1; n <= count; n++) {
		await p.until(`${pagesOf(e)}.innerText.trim().startsWith('${n} of')`);
		const page = await p.js(seen(e));
		all.push(page.text);
		cut += page.cut;
		if (n < count) await next();
	}
	return { count, cut, text: all.join(' ') };
}
const WHOLE = `${tale.replaceAll('\n', ' ')} The end, in Kit .`;

test('a long text flips pages in its box', async ({ person }) => {
	const id = await make('carol', { file: J(file) });
	const gm = await person('gm', { h: 1000 });
	await open(gm, id, 'carol', 'Bo');
	await gm.click('.tree .thing|Bo', 2);
	const [tall, diary] = [box('Tale'), `document.querySelector('.stage .held')`];
	await gm.until(`!!${pagesOf(tall)}&&!!${pagesOf(diary)}`);
	await gm.shot('first-pages');
	ok('a short text looks as it did', !(await gm.js(`${pagesOf(box('Short'))}`)));

	const turn = async (e: string) =>
		gm.click(await gm.place(`${e}.querySelector('[aria-label="Next page"]')`));
	const byMouse = await readThrough(gm, tall, () => turn(tall));
	ok('a page ends between two lines', byMouse.cut === 0 && byMouse.count > 2, byMouse);
	ok('and the next goes on from there', byMouse.text === WHOLE, byMouse.text);
	await gm.shot('last-page');
	const note = await readThrough(gm, diary, () => turn(diary));
	ok('a note open on a sheet does the same', note.cut === 0 && note.count > 2, note);
	ok('with all of its text', note.text === tale.replaceAll('\n', ' '), note.text);

	// By keys: PageUp and PageDown, and Tab, which reaches the list on the last page.
	await gm.js(`${tall}.querySelector('[role=textbox]').focus()`);
	for (let n = 1; n < byMouse.count; n++) await gm.key('PageUp');
	const byKeys = await readThrough(gm, tall, () => gm.key('PageDown'));
	ok('keys turn them too', byKeys.text === WHOLE && byKeys.cut === 0, byKeys);
	for (let n = 1; n < byMouse.count; n++) await gm.key('PageUp');
	await gm.until(`${pagesOf(tall)}.innerText.startsWith('1 of')`);
	await gm.key('Tab');
	await soon('a list that the keys reach shows its page', async () =>
		(await gm.js(seen(tall))).text.endsWith('The end, in Kit .')
	);
	await gm.key('Enter');
	await gm.click('.list:popover-open [role=option]|Sling');
	await gm.settled();
	await soon('and what is picked stays in view', async () =>
		(await gm.js(seen(tall))).text.endsWith('The end, in Sling .')
	);

	// Made larger on the screen, it is the same sheet, so its pages end where they did.
	await gm.click('.window [aria-label="Zoom in"]');
	for (let n = 1; n < note.count; n++)
		await gm.click(await gm.place(`${diary}.querySelector('[aria-label="Page before"]')`));
	const larger = await readThrough(gm, diary, () => turn(diary));
	ok('nor does a zoom change them', J(larger) === J(note), larger);
});

test('a finger turns the pages, and on a phone there are none', async ({ person }) => {
	const id = await make('carol', { file: J(file) });
	const [tall, diary] = [box('Tale'), `document.querySelector('.stage .held')`];
	const p = await person('tablet', { w: 1100, h: 1000, mobile: true });
	await p.go(`${BASE}/r/${id}?as=carol`);
	await p.until(`!!document.querySelector('.tree .thing')`);
	for (let n = 0; n < 2; n++) await p.tap('.tree .thing|Bo');
	await p.until(`!!${pagesOf(tall)}&&!!${pagesOf(diary)}`);
	const byTouch = await readThrough(p, tall, () =>
		p.tap('.stage [aria-label="Pages of Tale"] [aria-label="Next page"]')
	);
	ok('a finger turns them', byTouch.text === WHOLE && byTouch.cut === 0, byTouch);
	await p.shot('tablet');

	const phone = await person('phone', { w: 390, h: 800, mobile: true });
	await phone.go(`${BASE}/r/${id}?as=carol`);
	await phone.tap('[aria-label="Show the tree"]');
	await phone.tap('.tree .thing|Bo');
	await phone.until(`!!document.querySelector('.window .column .md')`);
	ok(
		'a phone shows it whole',
		!(await phone.has('.pages')) && (await phone.has('.window .column'))
	);
	const all = await phone.js(`document.querySelector('.window .column').innerText`);
	ok('to its end', all.includes(`Line ${LINES} of the tale.`));
	await phone.shot('phone');
});
