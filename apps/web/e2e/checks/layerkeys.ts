import { BASE, make, ok, soon, test, type Person } from '../lib';

const at = (x: number, y: number, z: number) => ({ tab: 'main', box: { x, y, w: 240, h: 160, z } });
const field = (id: string, label: string, n: number) => ({
	...{ id, label, kind: 'number', value: n },
	...at(n * 60, n * 48, n)
});
const FILE = {
	format: 2,
	dice: 'DiceBot',
	room: {
		kind: 'room',
		name: 'Table',
		holds: [
			{
				...{ kind: 'character', name: 'Mira', open: 'all' },
				tabs: [{ id: 'main', name: 'Main' }],
				fields: [field('low', 'Low', 0), field('mid', 'Mid', 1), field('top', 'Top', 2)]
			}
		]
	}
};
const SHEET = '.window[aria-label=Mira]';
const box = (id: string) => `${SHEET} .box[data-box=${id}]`;

/** Which field lies over which where all three meet, the uppermost first, as the page draws it. */
const drawn = (p: Person) =>
	p.js(`(() => {
		const r = (id) => document.querySelector('${SHEET} .box[data-box=' + id + ']').getBoundingClientRect();
		const [a, c] = [r('low'), r('top')];
		return document
			.elementsFromPoint((c.left + a.right) / 2, (c.top + a.bottom) / 2)
			.filter((e) => e.matches('.box'))
			.map((e) => e.dataset.box)
			.join();
	})()`) as Promise<string>;

test('⌘] and ⌘[ move what is selected through the layers', async ({ person }) => {
	const id = await make('carol', { file: JSON.stringify(FILE) });
	const carol = await person('carol');
	const bob = await person('bob', { dark: true });
	for (const p of [carol, bob]) {
		await p.go(`${BASE}/r/${id}?as=${p.name}`);
		await p.click('.tree .thing|Mira', 2);
		await p.until(`document.querySelectorAll('${SHEET} .stage .box').length === 3`, 'her sheet');
	}
	const everyone = async (what: string, want: string) => {
		for (const p of [carol, bob])
			await soon(
				`${p.name}: ${what}`,
				async () => (await drawn(p)) === want,
				() => drawn(p)
			);
	};
	const press = async (keys: string) => {
		await carol.key(keys);
		await carol.settled();
	};
	/** Heard after the page's own keys: whether the browser may still do what it does with them. */
	await carol.js(`addEventListener('keydown', (e) => (window.kept = !e.defaultPrevented))`);
	const free = () => carol.js('window.kept') as Promise<boolean>;
	const listed = async () => {
		await carol.key('?');
		await carol.until(`!!document.querySelector('[role=dialog]')`, 'the list');
		const list = await carol.js(
			`[...document.querySelectorAll('[role=dialog] dt')].map((e) => e.textContent + ' ' + e.nextElementSibling.textContent)`
		);
		await carol.shot('list');
		await carol.click('[role=dialog] [aria-label=Close]');
		return (list as string[]).filter((line) => /[[\]]$/.test(line)).map(shortly);
	};
	const FOUR = ['To the front ⇧⌘]', 'One forward ⌘]', 'One back ⌘[', 'Behind all ⇧⌘['];

	await everyone('they lie as they were laid', 'top,mid,low');
	await press('ControlOrMeta+BracketLeft');
	ok('while nobody arranges, ⌘[ is the browser’s', await free());

	await carol.click(`${SHEET} [aria-label=Arrange]`);
	await carol.until(`!!document.querySelector('${SHEET} .stage.laying')`, 'arranging');
	await bob.quiet();
	const heard = bob.frames.length;
	for (const keys of ['BracketRight', 'BracketLeft', 'Shift+BracketRight', 'Shift+BracketLeft']) {
		await press(`ControlOrMeta+${keys}`);
		ok(`with nothing selected ${keys} is the browser’s`, await free());
	}
	await bob.quiet();
	ok('and moves nothing', bob.frames.length === heard, bob.frames.slice(heard));
	ok('nor is it listed', !(await listed()).length);

	await carol.click(await carol.at(box('low'), 0.1, 0.1));
	await press('ControlOrMeta+BracketRight');
	ok('⌘] is the page’s', !(await free()));
	await everyone('it is over the nearest that it overlaps', 'top,low,mid');
	await press('ControlOrMeta+BracketLeft');
	ok('and so is ⌘[, which would leave the room', !(await free()));
	await everyone('⌘[ puts it behind that one again', 'top,mid,low');
	await press('ControlOrMeta+BracketLeft');
	ok('also with nothing left to go behind', !(await free()));

	await press('ControlOrMeta+Shift+BracketRight');
	await everyone('⇧⌘] brings it to the front of all', 'low,top,mid');
	await carol.shot('front');
	await press('ControlOrMeta+Shift+BracketLeft');
	await everyone('⇧⌘[ puts it behind all', 'top,mid,low');
	await press('ControlOrMeta+z');
	await everyone('undo takes that one press back', 'low,top,mid');
	await press('ControlOrMeta+z');
	await everyone('and the next one the press before it', 'top,mid,low');

	await carol.key('ControlOrMeta+BracketRight');
	await press('ControlOrMeta+BracketRight');
	await everyone('two quick presses pass two', 'low,top,mid');
	await press('ControlOrMeta+z');
	await everyone('each a step of its own', 'top,low,mid');

	const list = await listed();
	ok('the four are listed while they work', list.join() === FOUR.join(), list);
	const tips = await carol.js(
		`['To the front', 'One forward', 'One back', 'Behind all'].map((x) => document.querySelector('.tools [aria-label="' + x + '"]').dataset.tip)`
	);
	ok(
		'and each button’s hint shows its keys',
		tips.map(shortly).join() === FOUR.map((x) => x.replace(/ (\S+)$/, ' ($1)')).join(),
		tips
	);

	await carol.hover('.tools [aria-label="Behind all"]');
	await carol.until(
		`/Behind all \\(/.test(document.querySelector('.tip')?.textContent)`,
		'the hint'
	);
	await carol.shot('hint');

	// In the box with its name, the keys are the text's and the browser's.
	await carol.click(`${SHEET} .tools input`);
	await press('ControlOrMeta+BracketRight');
	ok('while its name is typed they are not the sheet’s', await free());
	await everyone('and it stays where it was', 'top,low,mid');
});

/** As a Mac writes the keys, wherever this runs. */
const shortly = (s: string) => s.replace('Ctrl+Shift+', '⇧⌘').replace('Ctrl+', '⌘');
