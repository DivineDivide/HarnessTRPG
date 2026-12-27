import { BASE, make, ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;
const table = (id: string, label: string, rows: string[]) => ({
	...{ id, label, kind: 'table' },
	columns: [{ id: 'name', name: 'Name', kind: 'text' }],
	value: rows.map((name, i) => ({ id: `${id}${i}`, cells: { name } }))
});
const PERKS = ['Core', 'Shield', 'Lens', 'Mirror', 'A very long name for a perk'];
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		id: 'camp01',
		kind: 'room',
		name: 'Camp',
		holds: [
			{
				...{ id: 'book01', kind: 'note', name: 'Book', open: 'all' },
				fields: [table('perks', 'Perks', PERKS)]
			},
			{
				...{ id: 'safe01', kind: 'note', name: 'Safe', seen: 'gm' },
				fields: [table('hush', 'Hush', ['Ghoul blood'])]
			},
			{
				...{ id: 'ada001', kind: 'character', name: 'Ada', open: 'all' },
				fields: [
					{ id: 'line', label: 'Line', kind: 'formula', formula: '"Has "&@grows' },
					{ id: 'grows', label: 'Grows', kind: 'tree' },
					{
						...{ id: 'dark', label: 'Dark', kind: 'tree' },
						...{ from: '{GM}safe01!hush', parents: { hush0: '' }, value: 'hush0' }
					}
				]
			}
		]
	}
};

const show = async (p: Person, id: string, as: string) => {
	await p.go(`${BASE}/r/${id}?as=${as}`);
	await p.until(`!!document.querySelector('.room')`);
	if (await p.page.$('[aria-label="Show the tree"]')) await p.tap('[aria-label="Show the tree"]');
	await p.until(`!!document.querySelector('.tree .thing')`);
};
const field = (label: string) =>
	`[...document.querySelectorAll('.detail .field')].find(f=>f.querySelector('label')?.textContent.trim()===${J(label)})`;
const node = (name: string) =>
	`[...${field('Grows')}.querySelectorAll('.node')].find(n=>n.textContent.trim()===${J(name)})`;
/** Each node by its name, how deep it stands, and a star on the picked one. */
const drawn = (p: Person, label = 'Grows') =>
	p.js(
		`[...(${field(label)}?.querySelectorAll('.node')??[])].map(n=>n.getAttribute('aria-level')+n.textContent.trim()+(n.ariaSelected==='true'?'*':'')).join()`
	) as Promise<string>;
const sees = (p: Person, what: string, tree: string) =>
	soon(
		`${p.name}: ${what}`,
		async () => (await drawn(p)) === tree,
		() => drawn(p)
	);
const line = (p: Person) => p.js(`${field('Line')}.innerText`) as Promise<string>;

test('a tree is hung, drawn and picked from', async ({ person }) => {
	const id = await make('carol', { file: J(file) });
	const gm = await person('gm', { h: 1000 });
	const alice = await person('alice', { h: 1000 });
	const bob = await person('bob', { dark: true, h: 1000 });
	await show(gm, id, 'carol');
	await show(alice, id, 'alice');
	await show(bob, id, 'bob');
	for (const p of [gm, alice, bob]) await p.click('.tree .thing|Ada');
	await gm.choose('Owner', 'Alice');

	// The GM draws it from the table, and hangs its rows one after the other.
	await soon('a new tree says what it needs', () =>
		gm.js(`/Pick its table/.test(${field('Grows')}.innerText)`)
	);
	await gm.click('.detail [aria-label="Settings of Grows"]');
	await gm.choose('Its rows from', 'Book: Perks');
	await soon('and then that no row is on it', () =>
		gm.js(`/Hang its rows/.test(${field('Grows')}.innerText)`)
	);
	await gm.choose('Hangs from', 'Nothing: it is a root');
	await sees(alice, 'the root', '1Core');
	for (const from of ['Core', 'Shield', 'Core']) {
		const before = await drawn(gm);
		await gm.choose('Hangs from', from);
		await soon('the next row is up', async () => (await drawn(gm)) !== before);
	}
	const whole = '1Core,2Shield,3Lens,2Mirror';
	for (const p of [gm, alice, bob]) await sees(p, 'the same tree', whole);
	ok('the last row still waits', (await gm.picked('Row')).startsWith('A very long name'));
	await gm.choose('Hangs from', 'Lens');
	const long = `${whole.replace('3Lens', '3Lens,4A very long name for a perk')}`;
	await sees(bob, 'and a fourth deep', long);
	await gm.choose('Row', 'Shield');
	await gm.click(
		await gm.place(
			`[...document.querySelectorAll('.settings label')].find(l=>l.textContent==='Hangs from').control`
		)
	);
	const hooks = (await gm.js(
		`[...document.querySelectorAll('.list:popover-open [role=option]')].map(o=>o.textContent.trim())`
	)) as string[];
	ok('none hangs below itself', !hooks.some((x) => /Shield|Lens|long/.test(x)), hooks);
	await gm.key('Escape');
	ok('with controls of the site’s own', !(await gm.native()).length, await gm.native());
	await gm.shot('settings');

	// Alice picks on her own sheet, by mouse and by key.
	await alice.until(`!!${node('Shield')}.matches('button')`);
	await alice.click(await alice.place(node('Shield')));
	for (const p of [gm, alice, bob])
		await sees(p, 'Shield is picked', long.replace('Shield', 'Shield*'));
	await soon('a formula reads it on another’s page', async () =>
		(await line(bob)).includes('Has Shield')
	);
	ok(
		'the way to it stands out',
		(await alice.js(`${field('Grows')}.querySelectorAll('path.lit').length`)) === 1
	);
	await alice.key('ArrowRight');
	await alice.key('Enter');
	await sees(bob, 'an arrow and Enter pick the next', long.replace('Lens', 'Lens*'));
	await alice.shot('picked');
	await alice.key('Enter');
	await sees(bob, 'the picked one again picks none', long);

	// Bob may look, and nothing more. What none but the GM may read says nothing at all.
	ok('Bob has nothing to press', !(await bob.has('.detail button.node')));
	ok('a hidden table’s tree is empty for Alice', (await drawn(alice, 'Dark')) === '');
	ok('which says why', /may not see/.test(await alice.js(`${field('Dark')}.innerText`)));
	ok('and drawn for the GM', (await drawn(gm, 'Dark')) === '1Ghoul blood*');
	for (const p of [alice, bob])
		ok(`${p.name} was never sent its rows`, !p.frames.some((f) => f.includes('Ghoul')));

	// On a phone.
	const phone = await person('alice2', { mobile: true, w: 390, h: 800 });
	await show(phone, id, 'alice');
	await phone.tap('.tree .thing|Ada');
	await phone.tap('[aria-label="Show the detail"]');
	await phone.until(`!!${node('Core')}`);
	const size = await phone.js(`${node('Core')}.getBoundingClientRect().height`);
	ok('a node is a finger high', size >= 40, size);
	const wide = await phone.js(
		`(s=>[s.scrollWidth>s.clientWidth,document.querySelector('.detail').scrollWidth<=document.querySelector('.detail').clientWidth])(${field('Grows')}.querySelector('.scrolls'))`
	);
	ok('the drawing scrolls and the pane doesn’t', J(wide) === '[true,true]', wide);
	await phone.js(`${node('Mirror')}.scrollIntoView({block:'center',inline:'center'})`);
	await phone.tap('.detail .node|Mirror');
	await sees(bob, 'a tap picks', long.replace('Mirror', 'Mirror*'));
	await phone.shot('phone');

	// In its window, as on its sheet.
	await gm.click('.detail .btn|Open window');
	await soon('its window draws it too', () =>
		gm.js(`document.querySelectorAll('.window .drawing .node').length===6`)
	);
	await gm.shot('window');
});
