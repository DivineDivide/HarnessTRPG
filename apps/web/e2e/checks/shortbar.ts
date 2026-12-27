import { writeFileSync } from 'node:fs';
import { byHand, open } from '../cellar';
import { make, ok, soon, test, type At, type Person, type Screen } from '../lib';

const J = JSON.stringify;
const LONG = 'Points left before the old wound reopens';

/** HP 7 of 12 in a box of its own: `h48` is 48 px high, and `n48` as high with its name. */
const box = (id: string, x: number, y: number, h: number, more: object = {}) => ({
	...{ id, label: `HP ${id}`, kind: 'resource', value: { cur: 7, max: 12 } },
	...{ tab: 'main', box: { x, y, w: 240, h } },
	...more
});
const bare = { hideLabel: true };
const HEIGHTS = [48, 64, 120];
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		kind: 'room',
		name: 'Shelf',
		holds: [
			{
				...{ kind: 'character', name: 'Mira', open: 'all' },
				tabs: [{ id: 'main', name: 'Main' }],
				fields: [
					box('h48', 0, 0, 48, bare),
					box('h64', 0, 64, 64, bare),
					box('h120', 0, 144, 120, bare),
					box('n48', 256, 0, 48),
					box('n64', 256, 64, 64),
					box('n120', 256, 144, 120),
					box('long48', 512, 0, 48, { label: LONG }),
					box('long88', 512, 64, 88, {
						label: LONG.replace('Points', 'Health'),
						box: { x: 512, y: 64, w: 200, h: 88 }
					}),
					box('mid', 512, 240, 48, { ...bare, box: { x: 512, y: 240, w: 152, h: 48 } }),
					box('small', 512, 176, 48, { ...bare, box: { x: 512, y: 176, w: 96, h: 48 } }),
					box('off', 624, 176, 48, { ...bare, bar: false, box: { x: 624, y: 176, w: 200, h: 48 } }),
					box('slim', 848, 176, 80, { bar: false, box: { x: 848, y: 176, w: 144, h: 80 } })
				]
			},
			{
				...{ kind: 'character', name: 'Bo', open: 'all' },
				fields: [
					{ id: 'hp', label: 'HP', kind: 'resource', value: { cur: 7, max: 12 } },
					...[false, true].map((cards) => ({
						...{
							id: cards ? 'cards' : 'rows',
							label: cards ? 'Packs' : 'Kit',
							kind: 'table',
							cards
						},
						columns: [{ id: 'uses', name: 'Uses', kind: 'resource', bar: true }],
						value: [{ id: `r${cards}`, cells: { uses: { cur: 2, max: 5 } } }]
					}))
				]
			}
		]
	}
};
const PLACED = file.room.holds[0].fields.map((f) => f.id);

/** Its box on Mira's sheet, or on a phone its row in the column. */
const at = (id: string) =>
	`.window[aria-label="Mira"] :is([data-box="${id}"], .column [data-field$="!${id}"])`;

interface Seen {
	/** Whether all of the number's line, and of the bar, is inside the box. */
	number: boolean;
	bar: boolean;
	/** Whether the bar fills the box, with the number over it. */
	behind: boolean;
	/** Whether there is nothing to scroll to. */
	still: boolean;
	/** How many of − and + there are to press. */
	buttons: number;
	/** What a pointer meets on each part of the number's line that isn't the part itself. */
	under: string[];
	name: number;
	all: object;
}
const seen = (p: Person, id: string, where = at(id)): Promise<Seen> =>
	p.js(`(() => {
		const box = document.querySelector(${J(where)});
		const rect = (e) => e.getBoundingClientRect();
		const line = [...box.querySelectorAll('.stepper > *, .number, .of')].filter((e) => e.offsetParent);
		const rail = box.querySelector('.rail');
		const label = box.querySelector('label');
		const o = rect(box);
		const within = (e) => {
			const r = rect(e);
			return r.width > 0 && r.height > 0 && r.left >= o.left - 0.5 && r.right <= o.right + 0.5 &&
				r.top >= o.top - 0.5 && r.bottom <= o.bottom + 0.5;
		};
		const r = rail && rect(rail);
		const scrolled = [...box.querySelectorAll('.content, .gauge')];
		const shown = (e) => [Math.round(rect(e).top - o.top), Math.round(rect(e).bottom - o.top)];
		return {
			number: line.length > 1 && line.every(within),
			bar: !!rail && within(rail),
			behind: !!rail && r.width > o.width - 5 && r.height > o.height - 5,
			still: scrolled.every((e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth),
			buttons: line.filter((e) => e.matches('button')).length,
			under: line.filter((e) => e.matches('button, input')).flatMap((e) => {
				const r = rect(e);
				const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
				return e.contains(hit) ? [] : [hit?.className ?? 'nothing'];
			}),
			name: label && within(label) ? rect(label).height / o.height * parseFloat(box.style.height) : 0,
			all: { o: [o.width, o.height], line: line.map(shown), rail: rail && shown(rail), label: label && shown(label) }
		};
	})()`);

/** The number as a page shows it: typed in, or only read. */
const number = (p: Person, id: string) =>
	p.js(
		`(e => e?.value ?? e?.textContent)(document.querySelector('${at(id)} :is(input, span.number)'))`
	) as Promise<string>;

/** Shows Mira's sheet, over the whole playground. */
async function sheet(p: Person, room: string, as: string) {
	await open(p, room, as);
	if (!(await p.has('.tree .thing')))
		await p.js(`document.querySelector('[aria-label="Show the tree"]')?.click()`);
	await p.click('.tree .thing|Mira', 2);
	const full = '.window[aria-label="Mira"] [aria-label="Fill the playground"]';
	if (await p.has(full)) await p.click(full);
	await p.until(`!!document.querySelector('${at('h48')}')`, 'arranged');
}

/** Mira is Alice's, once Alice is there. */
async function give(gm: Person) {
	const { things } = JSON.parse(gm.frames.find((f) => f.includes('"full"'))!).view;
	const mira = things.find((t: { name: string }) => t.name === 'Mira').id;
	await byHand(gm, { t: 'owner', id: mira, owner: 'alice' });
}

/** Where along the bar of a box, and how far down the box. */
const along = (p: Person, id: string, fx: number, fy = 0.5): Promise<At> =>
	p.js(`(() => {
		const r = document.querySelector('${at(id)} .rail').getBoundingClientRect();
		const o = document.querySelector('${at(id)}').getBoundingClientRect();
		return [r.left + r.width * ${fx}, Math.max(r.top, Math.min(r.bottom, o.top + o.height * ${fy}))];
	})()`);

/** How many changes to the room a page has heard of. */
const changes = (p: Person, from: number) =>
	p.frames
		.slice(from)
		.map((f) => JSON.parse(f))
		.filter((m) => m.ops?.some((o: { p: string[] }) => o.p[0] === 'things')).length;

/** The bar and the number are whole in every box, and one lies behind the other only in a short one. */
async function whole(p: Person, boxes: string[], short: string[], look = '') {
	const who = [p.name, look].filter(Boolean).join(', ');
	for (const id of boxes) {
		const s = await seen(p, id);
		ok(`${who}: ${id} has its whole number and its whole bar`, s.number && s.bar, s);
		ok(`${who}: ${id} has nothing to scroll to`, s.still, s);
		ok(
			`${who}: the bar of ${id} is ${short.includes(id) ? 'behind' : 'below'} the number`,
			s.behind === short.includes(id),
			s
		);
		ok(`${who}: nothing lies over the buttons of ${id}`, !s.under.length, s.under);
		if (p.name === 'alice' && id !== 'small') ok(`${who}: ${id} has − and +`, s.buttons === 2, s);
		if (/^[nl]/.test(id)) ok(`${who}: ${id} shows its name`, s.name > 11, s);
	}
}

/** Alice, whose sheet it is, and Bob, who only reads it. */
async function table(person: (name: string, screen?: Screen) => Promise<Person>, screen: Screen) {
	const gm = await person('carol');
	const id = await make('carol', { file: J(file) });
	await open(gm, id, 'carol');
	const alice = await person('alice', screen);
	const bob = await person('bob', screen);
	await Promise.all([sheet(alice, id, 'alice'), sheet(bob, id, 'bob')]);
	await give(gm);
	await alice.until(`!!document.querySelector('.window [role=slider]')`, 'hers to change');
	ok('Bob may not change it', !(await bob.has('.window :is(.stepper, input, [role=slider])')));
	return { alice, bob };
}

const DESK = { w: 1500, h: 900 };
const BARS = PLACED.filter((id) => !['off', 'slim'].includes(id));

test('a number and its bar are whole in every box', async ({ person }) => {
	const { alice, bob } = await table(person, DESK);
	const short = ['h48', 'n48', 'n64', 'long48', 'mid', 'small'];
	for (const p of [alice, bob])
		for (const look of ['system', 'grimoire', 'neon', 'case']) {
			await p.js(`document.documentElement.dataset.look = '${look}'`);
			await p.js(`document.fonts.ready.then(() => new Promise(requestAnimationFrame))`);
			await whole(p, BARS, short, look);
			const slim = await seen(p, 'slim');
			ok(
				`${p.name}, ${look}: a narrow box cuts nothing of a number without its bar`,
				slim.number,
				slim
			);
			await p.shot(`${p.name}-${look}`);
		}
});

test('and for a finger, whose buttons are larger', async ({ person }) => {
	const { alice, bob } = await table(person, { w: 1500, h: 900, mobile: true });
	const short = ['h48', 'h64', 'n48', 'n64', 'long48', 'long88', 'small'];
	// Two buttons for a finger and a number are wider than the narrow one.
	const boxes = BARS.filter((id) => id !== 'mid');
	for (const p of [alice, bob]) {
		await whole(p, boxes, short);
		await p.shot(p.name);
	}
	// The last one from the number itself.
	for (const id of ['h48', 'n64', 'small', 'n48']) {
		const from = id === 'n48' ? await alice.at(`${at(id)} input`) : await along(alice, id, 0.95);
		await alice.touch(from, await along(alice, id, 0.25));
		await soon(
			`${id}: a finger drags it`,
			async () => (await number(bob, id)) === '3',
			() => number(bob, id)
		);
	}
});

for (const id of HEIGHTS.flatMap((h) => [`h${h}`, `n${h}`]))
	test(`its bar is dragged, stepped and typed: ${id}`, async ({ person }) => {
		const { alice, bob } = await table(person, DESK);
		const both = async (n: string) =>
			(await number(alice, id)) === n && (await number(bob, id)) === n;
		const now = async () => [await number(alice, id), await number(bob, id)];

		// By hand along the bar, from a place that no button takes.
		await alice.settled();
		await bob.quiet();
		const heard = bob.frames.length;
		await alice.drag(await along(alice, id, 0.97), await along(alice, id, 0.25), async () => {
			ok('a drag shows the number at once', (await number(alice, id)) === '3', await now());
			ok('and sends nothing yet', changes(bob, heard) === 0);
		});
		await soon('let go, it is set for both', () => both('3'), now);
		await bob.quiet();
		ok('once', changes(bob, heard) === 1, changes(bob, heard));

		await alice.click(`${at(id)} .stepper button:last-child`);
		await alice.click(`${at(id)} .stepper button:last-child`);
		await soon('+ works', () => both('5'), now);
		await alice.click(`${at(id)} .stepper button:first-child`);
		await soon('− works', () => both('4'), now);

		// By key: the number, then the bar.
		await alice.type(`${at(id)} input`, '9');
		await soon('typed, it is set', () => both('9'), now);
		await alice.js(`document.querySelector('${at(id)} [role=slider]').focus()`);
		await alice.key('ArrowLeft');
		await alice.key('ArrowLeft');
		await soon("the bar's own keys work", () => both('7'), now);
		await alice.shot('focus');
	});

test('on a phone the bar stays below the number', async ({ person }) => {
	const { alice, bob } = await table(person, { w: 390, h: 844, mobile: true });
	for (const p of [alice, bob]) {
		for (const id of ['h48', 'n48']) {
			const s = await seen(p, id);
			ok(`${p.name}: ${id} has its whole number and its whole bar`, s.number && s.bar, s);
			ok(`${p.name}: ${id} has the bar below`, !s.behind, s);
		}
		await p.shot(p.name);
	}
	const reads = (n: string) => async () => (await number(bob, 'h48')) === n;
	await alice.touch(await along(alice, 'h48', 0.95), await along(alice, 'h48', 0.25));
	await soon('a finger drags it', reads('3'));
	await alice.tap(`${at('h48')} .stepper button:last-child`);
	await alice.tap(`${at('h48')} .stepper button:last-child`);
	await soon('+ works', reads('5'));
	await alice.tap(`${at('h48')} .stepper button:first-child`);
	await soon('− works', reads('4'));
});

test('a sheet nobody arranged, a cell and a card stay as they are', async ({ person }) => {
	const { alice, bob } = await table(person, DESK);
	for (const p of [alice, bob]) {
		await p.click('.tree .thing|Bo', 2);
		const [hp, ...cells] = ['hp', 'rows', 'cards'].map(
			(id) => `.window[aria-label="Bo"] [data-field$="!${id}"]`
		);
		await p.until(`!!document.querySelector('${hp}')`);
		const s = await seen(p, 'hp', hp);
		ok(`${p.name}: the bar is below the number`, s.number && s.bar && !s.behind, s);
		for (const cell of cells)
			ok(
				`${p.name}: and thin in ${cell}`,
				await p.js(`(e => e && e.offsetHeight < 8)(document.querySelector('${cell} .rail'))`)
			);
		await p.shot(p.name);
	}
});

test('a copied picture has the bar where the sheet has it', async ({ person }, info) => {
	const { alice } = await table(person, DESK);
	await alice.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await alice.js(`new MutationObserver(() => {
		const boxes = [...document.querySelectorAll('body > [inert] > article .box')];
		if (!boxes.length) return;
		window.drawn = Object.fromEntries(boxes.map((box) => {
			const [o, n, b] = [box, ...['.number', '.bar'].map((x) => box.querySelector(x))]
				.map((e) => e?.getBoundingClientRect());
			return [box.dataset.id, {
				behind: !!b && b.height > o.height - 5 && b.width > o.width - 5,
				whole: n.bottom <= o.bottom && (!b || b.bottom <= o.bottom)
			}];
		}));
	}).observe(document.body, { childList: true, subtree: true, attributes: true })`);
	await alice.click('.side button|Copy as picture');
	await soon('it is copied', () => alice.has('.side button|Copied'));
	const drawn = await alice.js('window.drawn');
	for (const id of PLACED) {
		const { behind } = await seen(alice, id);
		ok(`${id} as on the sheet`, drawn[id].behind === behind && drawn[id].whole, drawn[id]);
	}
	if (!process.env.SHOTS) return;
	const png = await alice.js(`navigator.clipboard.read()
		.then(([item]) => item.getType('image/png')).then((b) => b.arrayBuffer())
		.then((b) => btoa(Array.from(new Uint8Array(b), (x) => String.fromCharCode(x)).join('')))`);
	writeFileSync(info.outputPath('copied.png'), png, 'base64');
});

test('where the bar lies behind the number, a drag may begin on it', async ({ person }) => {
	const { alice, bob } = await table(person, DESK);
	const on = await alice.at(`${at('small')} input`);
	await alice.drag(on, await along(alice, 'small', 1), async () =>
		ok('it moves the bar', (await number(alice, 'small')) === '12', await number(alice, 'small'))
	);
	await soon('and sets it', async () => (await number(bob, 'small')) === '12');
	ok('nothing is left selected', (await alice.js(`getSelection().toString()`)) === '');
	const high = await alice.at(`${at('h120')} input`);
	await alice.drag(high, [high[0] + 100, high[1]]);
	ok('with the bar below, it moves nothing', (await number(alice, 'h120')) === '7');
	await alice.type(`${at('small')} input`, '5');
	await soon('a press alone types', async () => (await number(bob, 'small')) === '5');

	await alice.click(`${at('n48')} input`);
	await alice.write('11');
	await soon('what is being typed shows inside the box', () =>
		bob.js(`(() => {
			const [o, t] = ['', ' .typing'].map((x) => document.querySelector(${J(at('n48'))} + x))
				.map((e) => e?.getBoundingClientRect());
			return t && t.top >= o.top && t.bottom <= o.bottom && t.right <= o.right;
		})()`)
	);
	ok('and nothing scrolls for it', (await seen(bob, 'n48')).still);
	await bob.shot('typing');
});
