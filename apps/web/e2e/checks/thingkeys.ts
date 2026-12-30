import { byHand, cellar, show } from '../cellar';
import { ok, soon, test, type Person } from '../lib';

const item = (name: string) => ({ kind: 'item', name });
const FILE = JSON.stringify({
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ id: 'camp', kind: 'room', name: 'Camp' },
		holds: [
			{
				...{ id: 'ada', kind: 'character', name: 'Ada' },
				holds: [
					{ kind: 'backpack', name: 'Pack', open: 'all', holds: [item('Rope'), item('Lamp')] }
				]
			},
			{
				...{ id: 'ben', kind: 'character', name: 'Ben' },
				fields: [{ id: 'hp', label: 'HP', kind: 'number', value: 7 }]
			},
			{
				...{ id: 'mill', kind: 'scene', name: 'Mill', open: 'all' },
				holds: [{ id: 'gob', kind: 'character', name: 'Goblin', at: [1, 1] }]
			}
		]
	}
});

/** The tree as names, each with a dot for every layer it is in. */
const tree = (p: Person): Promise<string> =>
	p.js(
		`[...document.querySelectorAll('.tree > .row')].map((e)=>'.'.repeat(e.style.getPropertyValue('--depth'))+e.querySelector('.name').textContent).join(' ')`
	);
const shows = (p: Person, what: string, want: string, read = tree) =>
	soon(
		`${p.name}: ${what}`,
		async () => (await read(p)) === want,
		() => read(p)
	);
const says = (p: Person, words: string) =>
	soon(
		`${p.name} is told: ${words}`,
		async () => (await p.toast()).startsWith(words),
		() => p.toast()
	);
const front = (p: Person): Promise<string> =>
	p.js(`document.querySelector('.window.front')?.getAttribute('aria-label')??''`);
/** The row the keyboard is on, and what is selected. */
const row = (p: Person): Promise<string> =>
	p.js(
		`(document.activeElement.closest('.tree .thing')?.textContent.trim()??'')+' '+(document.querySelector('.tree .thing.on')?.textContent.trim()??'')`
	);
const keys = async (p: Person) => {
	await p.key('?');
	await p.until(`!!document.querySelector('[role=dialog] dl')`);
	const all: string[] = await p.js(
		`[...document.querySelectorAll('[role=dialog] dt')].map((e)=>e.textContent)`
	);
	await p.shot('keys');
	return all;
};

const WHOLE = 'Camp .Ada ..Pack ...Rope ...Lamp .Ben .Mill ..Goblin';
const UNDO = 'ControlOrMeta+z';

test('a thing is removed, moved, copied, named and hidden by key', async ({ person }) => {
	const gm = await person('gm');
	const bob = await person('bob', { dark: true });
	const { ids } = await cellar(gm, {}, FILE);
	await bob.go(gm.page.url().replace('carol', 'bob'));
	await shows(bob, 'the room as it came', WHOLE);
	await byHand(gm, { t: 'owner', id: ids.Rope, owner: 'bob' });

	// Removed, at once or once more asked.
	await show(gm, 'Lamp');
	await gm.key('Delete');
	await shows(gm, 'Delete removes it', WHOLE.replace(' ...Lamp', ''));
	await says(gm, 'Removed Lamp.');
	await gm.key(UNDO);
	await shows(gm, 'and it is taken back', WHOLE);
	await show(gm, 'Pack');
	await gm.key('Backspace');
	await says(gm, 'Press Delete again to remove Pack');
	await show(gm, 'Ada');
	await gm.key('Delete');
	await says(gm, 'Press Delete again to remove Ada');
	await gm.settled();
	ok('what holds others is asked about, each for itself', (await tree(gm)) === WHOLE);
	await gm.shot('asked');
	await gm.key('Delete');
	await shows(gm, 'the second time it goes with all it holds', 'Camp .Ben .Mill ..Goblin');
	await shows(bob, 'for Bob too', 'Camp .Ben .Mill ..Goblin');
	await gm.key(UNDO);
	await shows(gm, 'and comes back whole', WHOLE);

	// Where they are the text's, the list's or the field's.
	await show(gm, 'Ben');
	await gm.click('.side input.name');
	await gm.key('End');
	for (const key of ['Backspace', 'h', 'n']) await gm.key(key);
	await gm.key('Escape');
	await shows(gm, 'in a box they are letters', WHOLE.replace('Ben', 'Behn'));
	await gm.key(UNDO);
	await shows(gm, 'taken back', WHOLE);
	await gm.click('.detail [aria-label="Settings of HP"]');
	await gm.key('Delete');
	const all = await keys(gm);
	for (const key of ['Delete', 'h', 'w']) await gm.key(key);
	await gm.key('Escape');
	await gm.settled();
	ok('from a field or a list they remove nothing', (await tree(gm)) === WHOLE, await tree(gm));
	const named = ['Remove it', 'Rename it', 'Copy it beside itself', 'Cut what is selected'];
	ok(
		'the list under ? has them',
		[...named, 'Hide it'].every((x) => all.includes(x)),
		all
	);

	// Moved.
	await show(gm, 'Lamp');
	await gm.key('ControlOrMeta+x');
	await says(gm, 'Cut Lamp.');
	await show(gm, 'Ben');
	await gm.key('ControlOrMeta+v');
	await shows(gm, 'cut and pasted', 'Camp .Ada ..Pack ...Rope .Ben ..Lamp .Mill ..Goblin');
	await gm.key('ControlOrMeta+v');
	await gm.settled();
	ok('it is pasted once', (await tree(gm)).split('Lamp').length === 2, await tree(gm));
	await gm.key(UNDO);
	await shows(gm, 'and goes back', WHOLE);

	// Copied beside itself, and the copy again.
	await show(gm, 'Lamp');
	await gm.key('ControlOrMeta+d');
	await shows(gm, 'one more', WHOLE.replace('Lamp', 'Lamp ...Lamp'));
	await gm.settled();
	await gm.key('ControlOrMeta+d');
	await shows(gm, 'and one more', WHOLE.replace('Lamp', 'Lamp ...Lamp ...Lamp'));
	for (let i = 0; i < 2; i++) {
		await gm.key(UNDO);
		await gm.settled();
	}
	await shows(gm, 'all taken back', WHOLE);

	// Named, from behind the chat and with the pane shut.
	await show(gm, 'Lamp');
	await gm.click('.side .tabs button:last-child');
	const typing = () => gm.until(`document.activeElement.matches('.side input.name')`);
	await gm.key('r');
	await typing();
	await gm.write('Lantern');
	await gm.key('Enter');
	await shows(gm, 'R names it', WHOLE.replace('Lamp', 'Lantern'));
	await gm.click('[aria-label="Hide the detail"]');
	await gm.key('F2');
	await typing();
	await gm.write('Lamp');
	await gm.key('Enter');
	await shows(gm, 'and so does F2', WHOLE);

	// Hidden and shown.
	await show(gm, 'Ben');
	await gm.key('h');
	await shows(bob, 'Ben is gone', WHOLE.replace(' .Ben', ''));
	await gm.settled();
	await gm.key('h');
	await gm.settled();
	ok('a second H shows nothing', !(await tree(bob)).includes('Ben'), await tree(bob));
	await gm.key('Shift+h');
	await shows(bob, 'Shift+H shows him', WHOLE);

	// Bob has them for what is his, and for nothing else.
	await show(bob, 'Ben');
	for (const key of ['Delete', 'Delete', 'h', 'r', 'ControlOrMeta+d']) await bob.key(key);
	await bob.settled();
	ok('what is not his stays', (await tree(gm)) === WHOLE, await tree(gm));
	const his = await keys(bob);
	ok(
		'nor is he told of them',
		![...named.slice(0, 3), 'Hide it'].some((x) => his.includes(x)),
		his
	);
	await bob.key('Escape');
	await show(bob, 'Rope');
	await bob.key('Delete');
	await shows(gm, 'his own he removes', WHOLE.replace(' ...Rope', ''));
});

test('the map, the windows and the tree go by key', async ({ person }) => {
	const gm = await person('gm');
	await cellar(gm, {}, FILE);
	const token = '.window .map .thing.token';
	const button = (name: string) => gm.has(`.detail .btn|${name}`);

	await gm.click('.tree .thing|Mill', 2);
	await gm.click(token);
	await gm.key('p');
	await soon('P takes it off the map', () => button('Put it on the map'));
	await gm.key('p');
	await soon('and puts it back', () => gm.has(token));
	await gm.click('[aria-label="Hide the detail"]');
	await gm.key('m');
	await soon('M marks it with the pane shut', () => gm.has('.window .aim'));
	await gm.settled();
	await gm.key('m');
	await soon('and takes the mark off', async () => !(await gm.has('.window .aim')));
	await gm.click('[aria-label="Show the detail"]');

	// The window in front, also when what stood there is gone.
	await gm.click('.tree .thing|Ada', 2);
	await gm.click('.tree .thing|Ben', 2);
	await shows(gm, 'Ben is in front', 'Ben', front);
	await gm.key('Delete');
	await shows(gm, 'once he is removed, Ada is', 'Ada', front);
	await gm.key('e');
	await soon('and E is for her sheet', () => gm.has('.window[aria-label=Ada] .done'));
	await gm.key('Delete');
	await gm.key('Delete');
	await gm.settled();
	ok('while it is arranged, Delete removes no thing', /Ada/.test(await tree(gm)), await tree(gm));
	await gm.key('e');
	await gm.key('w');
	await shows(gm, 'W closes it', 'Mill', front);
	await gm.key('w');
	await shows(gm, 'and the next', '', front);

	// The tree.
	const go = async (key: string, want: string) => {
		await gm.key(key);
		await shows(gm, `${key} goes to ${want}`, `${want} ${want}`, row);
	};
	await show(gm, 'Ada');
	await go('ArrowDown', 'Pack');
	await go('ArrowRight', 'Rope');
	await go('ArrowDown', 'Lamp');
	await go('ArrowUp', 'Rope');
	await go('ArrowLeft', 'Pack');
	await gm.key('ArrowLeft');
	await shows(gm, 'left folds', 'Camp .Ada ..Pack .Mill ..Goblin');
	await go('ArrowDown', 'Mill');
	await go('ArrowUp', 'Pack');
	await gm.key('ArrowRight');
	await shows(gm, 'and right unfolds', 'Camp .Ada ..Pack ...Rope ...Lamp .Mill ..Goblin');
	await gm.shot('tree');
});
