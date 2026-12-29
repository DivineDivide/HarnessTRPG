import { cell, cellar, field, said, show, turn } from '../cellar';
import { BOX, CHAT, ok, soon, test, type Person } from '../lib';

const table = (id: string, label: string, rows: object, more = {}) => ({
	...{ id, label, kind: 'table' },
	columns: [
		{ id: 'name', name: 'Name', kind: 'text' },
		{ id: 'qty', name: 'Qty', kind: 'number' }
	],
	value: Object.entries(rows).map(([name, qty], i) => ({ id: `${id}${i}`, cells: { name, qty } })),
	...more
});
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ kind: 'room', name: 'Study' },
		fields: [{ id: 'turn', label: 'Turn', kind: 'clock', value: 1 }],
		holds: [
			{
				...{ id: 'bo0001', kind: 'character', name: 'Bo', open: 'all' },
				fields: [
					{ id: 'luck', label: 'Luck', kind: 'number', value: 1 },
					{ id: 'story', label: 'Story', kind: 'text', value: 'Born at sea.' },
					table('bag', 'Bag', { Apple: 5 }, { from: 'shop01!wares' })
				]
			},
			{
				...{ id: 'shop01', kind: 'note', name: 'Shop' },
				fields: [table('wares', 'Wares', { Rope: 1, Lamp: 1 })]
			}
		]
	}
};

const luck = `${field('Luck')}?.querySelector('input')`;
const typing = (p: Person) => p.js(`document.activeElement.matches('input, textarea')`);
const shows = (p: Person, what: string, e: string, value: string) =>
	soon(
		`${p.name}: ${what}`,
		async () => (await p.js(e)) === value,
		() => p.js(e)
	);

test('Esc leaves a text box, and Ctrl+Y does it again', async ({ person }) => {
	const gm = await person('gm', { h: 1000 });
	await cellar(gm, {}, JSON.stringify(file));
	await show(gm, 'Bo');

	// A number is typed over: Esc keeps it, and a letter is a key again.
	await gm.click(await gm.place(luck));
	await gm.write('7');
	await gm.key('n');
	ok('an n typed in a box is a letter', (await gm.js(`${luck}.value`)) === '7n');
	await gm.key('Backspace');
	await gm.key('Escape');
	ok('Esc leaves the box', !(await typing(gm)));
	await gm.settled();
	await shows(gm, 'what was typed is kept', `${luck}.value`, '7');
	await soon(
		'and sent, in one line',
		async () => (await gm.log())[0] === 'Carol (GM): Bo: Luck 1 → 7',
		() => gm.log()
	);
	await gm.key('n');
	await shows(gm, 'N turns the clock', turn, '2');

	// What was taken back is done again.
	await gm.key('ControlOrMeta+z');
	await shows(gm, 'Ctrl+Z takes the turn back', turn, '1');
	await gm.key('ControlOrMeta+z');
	await shows(gm, 'and then the number', said(field('Luck')), '1');
	await gm.key('ControlOrMeta+y');
	await shows(gm, 'Ctrl+Y brings the number back', said(field('Luck')), '7');
	await gm.key('ControlOrMeta+y');
	await shows(gm, 'and then the turn', turn, '2');

	// A box that sends nothing keeps its words, and nothing is rolled.
	let lines = (await gm.log()).length;
	await gm.click(CHAT);
	await gm.click(BOX);
	await gm.write('2d6');
	await gm.key('Escape');
	ok('Esc leaves the dice line', !(await typing(gm)));
	ok('with its dice in it', (await gm.js(`document.querySelector('${BOX}').value`)) === '2d6');
	await gm.quiet();
	ok('not rolled', (await gm.log()).length === lines, await gm.log());

	// Letters still being put together are the input method's, and so is its Esc.
	await gm.click(BOX);
	await gm.cdp('Input.imeSetComposition', { text: 'ㄓ', selectionStart: 1, selectionEnd: 1 });
	await gm.key('Escape');
	ok('Esc in the middle of a word does not leave', await typing(gm));
	await gm.cdp('Input.insertText', { text: '' });
	await gm.key('Escape');
	ok('the next one does', !(await typing(gm)));

	// A cell takes back what was typed there.
	await gm.click('.side .tabs button:first-child');
	const qty = `${cell('Bag', 0, 'Qty')}?.querySelector('textarea')`;
	lines = (await gm.log()).length;
	await gm.click(await gm.place(qty));
	await gm.write('99');
	await gm.key('Escape');
	ok('Esc leaves a cell', !(await typing(gm)));
	await gm.quiet();
	ok('as it was', (await gm.js(`${qty}.value`)) === '5', await gm.js(`${qty}.value`));
	ok('and says nothing of it', (await gm.log()).length === lines, await gm.log());

	// A long text is ended, and kept.
	await gm.click(await gm.place(`${field('Story')}?.querySelector('.write')`));
	await gm.write(' Lost at cards.');
	await gm.key('Escape');
	const story = `${field('Story')}?.querySelector('.write')?.textContent.trim()`;
	await shows(gm, 'Esc ends a long text', story, 'Born at sea. Lost at cards.');

	// A list closes, and nothing else happens: one with a search in it, and one beside a text box.
	const open = (what: string) => gm.js(`!!document.querySelector('${what}:popover-open')`);
	const from = `${field('Bag')}?.querySelector('[aria-haspopup=dialog]')`;
	await gm.click(await gm.place(from));
	await gm.until(`document.activeElement.matches('.panel:popover-open input')`);
	await gm.write('Ro');
	await gm.key('Escape');
	await soon('Esc in a list’s search closes the list', async () => !(await open('.panel')));

	await gm.click('.clocks .reading');
	await gm.until(`!!document.querySelector('.drives:popover-open')`);
	await gm.js(`${luck}.focus()`);
	await gm.key('Escape');
	await soon('Esc closes a list left open', async () => !(await open('.drives')));
	ok('and only the list', await typing(gm));
	await gm.key('Escape');
	ok('the next Esc leaves the box', !(await typing(gm)));

	// So does the list of keys, which has the one and not the other twice.
	await gm.key('?');
	await gm.until(`!!document.querySelector('[aria-modal=true]')`);
	const listed = (await gm.js(
		`[...document.querySelectorAll('[aria-modal=true] dt')].map(x=>x.textContent+' '+x.nextElementSibling.textContent)`
	)) as string[];
	ok('the list under ? has Esc', listed.includes('Leave the text box Esc'), listed);
	const again = listed.filter((x) => x.startsWith('Do it again'));
	ok('and doing it again once', again.length === 1 && !again[0].endsWith('Y'), again);
	ok('and no line without words', !listed.some((x) => x.startsWith(' ')), listed);
	await gm.shot('keys');
	await gm.js(`${luck}.focus()`);
	await gm.key('Escape');
	await soon('Esc closes it', async () => !(await gm.has('[aria-modal=true]')));
	ok('and only it', await typing(gm));
});

test('the list of keys fits a phone', async ({ person }) => {
	const gm = await person('gm', { w: 390, h: 844, mobile: true });
	await cellar(gm, {}, JSON.stringify(file));
	await gm.tap('[aria-label="Show the detail"]');
	await gm.tap('[aria-label="Shortcuts"]');
	await gm.until(`!!document.querySelector('[aria-modal=true]')`);
	const card = `(r=>r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight)(document.querySelector('[aria-modal=true]').getBoundingClientRect())`;
	ok('all of it is on the screen', await gm.js(card));
	await gm.shot('phone');
});
