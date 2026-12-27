import { cellar, show } from '../cellar';
import { BASE, ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;
const part = (title: string) =>
	`[...document.querySelectorAll('.detail .part')].find(x=>x.querySelector('.title').textContent===${J(title)})`;
const open = (p: Person, title: string) =>
	p.js(`${part(title)}?.querySelector('.fold').getAttribute('aria-expanded')`) as Promise<
		string | undefined
	>;
const fold = async (p: Person, title: string) =>
	p.click(await p.place(`${part(title)}.querySelector('.fold')`));
/** The names on one side of the drawing. */
const side = (p: Person, where: 'into' | 'out') =>
	p.js(
		`[...document.querySelectorAll('.around .${where} .thing')].map(e=>e.textContent.trim())`
	) as Promise<string[]>;
const around = (name: string) => `.around .thing|${name}`;
const tip = (p: Person, name: string) =>
	p.js(
		`[...document.querySelectorAll('.around .thing')].find(e=>e.textContent.trim()===${J(name)})?.dataset.tip`
	) as Promise<string>;

test('the detail says little, and shows more when asked', async ({ person }) => {
	const gm = await person('gm', { folded: true });
	const alice = await person('alice', { folded: true });
	const { id } = await cellar(gm, { alice });
	await show(gm, 'Mira');
	await show(alice, 'Mira');

	ok('what is used in play is open', (await open(gm, 'Fields')) === 'true');
	ok('who may see it is one line', (await open(gm, 'Place and access')) === 'false');
	ok('and so is the rest', (await open(gm, 'More')) === 'false');
	ok('no box asks for a new field yet', !(await gm.has('.detail [placeholder="New field"]')));
	ok('with controls of the site’s own', !(await gm.native()).length, await gm.native());
	await gm.shot('folded');

	await gm.click('.detail [aria-label="Add a field"]');
	ok('the + opens it', await gm.has('.detail [placeholder="New field"]'));
	await fold(gm, 'Place and access');
	ok('a press opens a part', await gm.has('.detail label|Owner'));
	await gm.page.reload();
	await gm.until(`!!document.querySelector('.detail .part')`);
	ok('and this browser remembers it', (await open(gm, 'Place and access')) === 'true');
	await fold(gm, 'Place and access');

	// What works with what, drawn.
	const held = await side(gm, 'out');
	ok('the drawing shows what Mira holds', held.includes('Drink potion'), held);
	ok('and what holds her', (await side(gm, 'into')).includes('Cellar'));
	await show(gm, 'Bo');
	const nibble = await tip(gm, 'Nibble');
	ok('a Move that a field of his hears says so', /Bag hears it/.test(nibble), nibble);
	await gm.click(around('Shout'));
	await soon('a press on it goes there', async () => (await gm.detail()) === 'Shout');
	ok('and the way back is drawn there', (await side(gm, 'into')).includes('Bo'));
	ok('with what hears it', (await side(gm, 'out')).includes('Cultist'), await side(gm, 'out'));
	await gm.shot('around');

	// The Cultist is hidden from Alice: neither its name nor that something is left out may show.
	await show(alice, 'Shout');
	const all = [...(await side(alice, 'into')), ...(await side(alice, 'out'))];
	ok('Alice’s drawing has only what she sees', all.join() === 'Bo', all);
	const text = (await alice.js(`document.querySelector('.detail').innerText`)) as string;
	ok('and says nothing of the rest', !/hidden|#REF|undefined|\d+ more$/im.test(text), text);

	// A phone, by touch.
	const phone = await person('bob', { folded: true, mobile: true, w: 390, h: 800 });
	await phone.go(`${BASE}/r/${id}?as=bob`);
	await phone.until(`!!document.querySelector('.room')`);
	await phone.tap('[aria-label="Show the detail"]');
	await phone.until(`!!document.querySelector('.detail .part')`);
	const wide = await phone.js(
		`(d=>d.scrollWidth-d.clientWidth)(document.querySelector('.detail'))`
	);
	ok('nothing on a phone is wider than its pane', wide <= 0, wide);
	const small = await phone.js(
		`[...document.querySelectorAll('.detail .fold')].filter(e=>e.getBoundingClientRect().height<40).length`
	);
	ok('and each part is a finger high', small === 0, small);
	await phone.shot('phone');
});
