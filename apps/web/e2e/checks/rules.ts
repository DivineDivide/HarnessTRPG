import { byHand, cell, cellar, field, heard, leaked, said, SECRET, show, turn } from '../cellar';
import { ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;
/** The box of a rule by its place on the page: its condition, or one of its lines. */
const box = (rule: number, label: string) =>
	`[...(document.querySelectorAll('.settings .rule')[${rule}]?.querySelectorAll('.formula')??[])].find(f=>f.querySelector('label').textContent.trim()===${J(label)})`;
const shows = (p: Person, what: string, e: string, value: string) =>
	soon(
		`${p.name}: ${what}`,
		async () => (await p.js(e)) === value,
		() => p.js(e)
	);
const write = async (p: Person, rule: number, label: string, text: string) => {
	await p.until(`!!${box(rule, label)}`);
	await p.click(await p.place(`${box(rule, label)}.querySelector('textarea')`));
	await p.key('ControlOrMeta+a');
	await p.write(text);
	await p.key('Escape');
	await p.click(await p.place(`${box(rule, label)}.querySelector('textarea')`));
	await p.key('ControlOrMeta+a');
	await p.write(text);
};
/** Adds a rule where the settings are open, for when `cause`. */
const add = async (p: Person, cause: string, nth = 0) => {
	await p.click(await p.place(`document.querySelectorAll('.settings .add button.select')[${nth}]`));
	await p.click(`.list:popover-open [role=option]|${cause}`);
};
const press = (name: string) => `.detail [aria-label="${name}"]`;
const tipOf = (p: Person) =>
	p.js(`(e=>e?.matches(':popover-open')?e.textContent:'')(document.getElementById('tip'))`);
const grey = (name: string) =>
	`document.querySelector(${J(press(name))})?.getAttribute('aria-disabled')`;
/** The file a page was sent of its whole room. */
const fileOf = (p: Person): string =>
	JSON.parse(p.frames.filter((f) => f.startsWith('{"t":"file"')).at(-1)!).json;
const latest = async (p: Person) => (await p.log())[0];

test('a potion is drunk: rules are written and pressed', async ({ person }) => {
	const gm = await person('gm', { h: 1000 });
	const alice = await person('alice', { h: 1000 });
	const bob = await person('bob');
	await cellar(gm, { alice, bob });
	await show(alice, 'Mira');
	await show(bob, 'Mira');
	const hp = said(field('HP'));
	const potions = said(cell('Inventory', 0, 'Qty'));

	await soon(
		'a Move that nothing hears is grey',
		async () => (await alice.js(grey('Use Drink potion'))) === 'true'
	);

	// On HP, typed with names: a wrong one is told of beside its box, and a name is offered.
	await alice.click('.detail [aria-label="Settings of HP"]');
	await add(alice, 'Drink potion');
	await alice.until(`document.querySelectorAll('.settings .rule').length===2`);
	await write(alice, 1, 'If', 'XLOOKUP("Healing potion",Inventory[Name],Inventory[Qty])>0');
	await alice.key('Enter');
	await write(alice, 1, 'Do', 'Potions -= 1');
	await alice.key('Enter');
	await shows(
		alice,
		'what is wrong stands beside the box',
		`${box(1, 'Do')}.querySelector('.error').textContent`,
		`That can't be read: nothing is called "Potions".`
	);
	await alice.click(await alice.place(`${box(1, 'Do')}.querySelector('textarea')`));
	await alice.key('ControlOrMeta+a');
	await alice.page.keyboard.type('H');
	await alice.until(`!!document.querySelector('.hints [role=option]')`);
	await alice.shot('writing');
	await alice.key('Tab');
	await alice.page.keyboard.type(' += 1d6');
	await alice.key('Enter');
	await alice.until(`!!${box(1, 'Do, line 2')}`);
	await alice.settled();

	// And on a column, in the same way.
	await alice.click('.detail [aria-label="Settings of HP"]');
	await alice.click('.detail [aria-label="Settings of Inventory"]');
	await alice.click('.settings [aria-label="Settings of Qty"]');
	await add(alice, 'Drink potion');
	await write(alice, 0, 'If', 'AND(Name="Healing potion",Qty>0)');
	await alice.key('Enter');
	await write(alice, 0, 'Do', 'Qty -= 1');
	await alice.key('Enter');
	await alice.settled();
	await alice.shot('column');

	// The button says on focus what it will do. One press is one line, and one step to undo.
	await soon(
		'now it can be pressed',
		async () => (await alice.js(grey('Use Drink potion'))) === 'false'
	);
	const lines = `document.querySelector(${J(press('Use Drink potion'))}).parentElement.querySelector('ul').textContent`;
	ok(
		'what it does stands under it',
		/HP \+= 1d6 \(if XLOOKUP.*Inventory: Qty -= 1/.test(await alice.js(lines)),
		await alice.js(lines)
	);
	await bob.quiet();
	const since = bob.frames.length;
	await alice.js(`document.querySelector(${J(press('Use Drink potion'))}).focus()`);
	await alice.key('Enter');
	for (const p of [alice, bob]) await shows(p, 'a potion is gone', potions, '1');
	const line =
		/^Alice: Drink potion · Mira: HP 7\/12 → (\d+)\/12, Inventory Healing potion: Qty 2 → 1 \(1d6=(\d)\)$/;
	for (const p of [gm, alice, bob])
		await soon(
			`${p.name} reads the press in one line`,
			async () => {
				const m = line.exec(await latest(p));
				return !!m && Number(m[1]) === 7 + Number(m[2]);
			},
			() => p.log()
		);
	ok('and was sent it once', heard(bob, since).length === 1, heard(bob, since));
	await alice.click('[aria-label="Take back your last change"]');
	await shows(alice, 'one undo brings back the potion', potions, '2');
	await shows(alice, 'and the points', hp, '7');

	// With none left, it is grey, says why, and nothing comes of a press.
	for (const n of ['1', '0']) {
		await alice.click(press('Use Drink potion'));
		await shows(alice, `${n} left`, potions, n);
	}
	await soon('it is grey', async () => (await alice.js(grey('Use Drink potion'))) === 'true');
	await alice.settled();
	const before = (await alice.log()).length;
	await alice.key('Tab');
	await alice.key('Shift+Tab');
	const why = "None of its rules' conditions hold now.";
	await soon(
		'focus tells why',
		async () => (await tipOf(alice)).startsWith(why),
		() => tipOf(alice)
	);
	await alice.shot('grey');
	await alice.key('Enter');
	await soon('and so does a press', async () => (await alice.toast()) === why);
	ok('which is no news', (await alice.log()).length === before);

	// One that fails takes back all of its press, and the log says why.
	await alice.click(await alice.place(`${cell('Inventory', 0, 'Qty')}.querySelector('textarea')`));
	await alice.key('ControlOrMeta+a');
	await alice.write('5');
	await alice.key('Enter');
	await alice.click('.detail [aria-label="Settings of Inventory"]');
	await alice.click('.detail [aria-label="Settings of Statuses"]');
	await alice.settled();
	await add(alice, 'Drink potion');
	await write(alice, 0, 'Do', 'Statuses += 1/0');
	await alice.key('Enter');
	await alice.settled();
	const points = await alice.js(hp);
	await alice.click(press('Use Drink potion'));
	await soon(
		'the log says why it failed',
		async () =>
			/^Alice: Drink potion changed nothing · Mira: the rule on Statuses failed\. It divides by zero\.$/.test(
				await latest(alice)
			),
		() => alice.log()
	);
	ok('no potion is gone', (await alice.js(potions)) === '5');
	ok('and no point came', (await alice.js(hp)) === points);

	ok('Bob was not sent how it works', !bob.frames.some((f) => f.includes('XLOOKUP')));
	for (const p of [alice, bob])
		ok(`${p.name}: no control of the browser's`, !(await p.native()).length, await p.native());
});

test('one press for all, a button in a row, and what counts down', async ({ person }) => {
	const gm = await person('gm', { h: 1000 });
	const alice = await person('alice', { h: 1000, dark: true });
	const bob = await person('bob');
	const { ids, room } = await cellar(gm, { alice, bob });
	await show(gm, 'Mira');
	await show(alice, 'Mira');
	await show(bob, 'Bo');
	const hp = said(field('HP'));

	// A hidden Move of the GM's touches every player: they are told what it did, not of it.
	await gm.click('.detail [aria-label="Settings of HP"]');
	await add(gm, 'Blast');
	await write(gm, 1, 'Do', 'HP = 2');
	await gm.key('Enter');
	await gm.settled();
	await byHand(gm, { t: 'press', id: ids.Blast });
	await shows(alice, 'it reaches Mira', hp, '2');
	await soon('and Bo', async () => Number(await bob.js(hp)) < 9);
	for (const p of [alice, bob]) {
		await soon(
			`${p.name} is told what changed`,
			async () =>
				/^Carol \(GM\): Mira: HP 7\/12 → 2\/12 · Bo: HP 9\/9 → \d\/9/.test(await latest(p)),
			() => p.log()
		);
		ok(`${p.name} is not told by what`, !p.frames.some((f) => f.includes('Blast')));
	}

	// A column that is a button: pressed in a row, it runs that row's rules.
	await gm.click('.detail [aria-label="Settings of HP"]');
	await gm.click('.detail [aria-label="Settings of Inventory"]');
	await gm.click(await gm.place(`document.querySelector('.settings form .select')`));
	await gm.click('.list:popover-open [role=option]|Button');
	await gm.type('[aria-label="New column in Inventory"]', 'Eat');
	await gm.until(`!!document.querySelector('.settings [aria-label="Settings of Eat"]')`);
	await gm.click('.settings [aria-label="Settings of Qty"]');
	await add(gm, 'Eat in Inventory');
	await write(gm, 0, 'If', 'Qty>0');
	await gm.key('Enter');
	await write(gm, 0, 'Do', 'Qty -= 1');
	await gm.key('Enter');
	await gm.shot('button');
	await alice.until(`${grey('Eat of Rope')}==='false'`);
	await alice.click(press('Eat of Rope'));
	await shows(alice, 'the rope is eaten', said(cell('Inventory', 1, 'Qty')), '0');
	ok('and no potion', (await alice.js(said(cell('Inventory', 0, 'Qty')))) === '2');
	await soon(
		'its button is grey now',
		async () => (await alice.js(grey('Eat of Rope'))) === 'true'
	);
	ok('the other is not', (await alice.js(grey('Eat of Healing potion'))) === 'false');
	await alice.hover(press('Eat of Healing potion'));
	await soon(
		'a mouse over it reads what it does',
		async () => (await tipOf(alice)) === 'Qty -= 1 (if Qty>0)',
		() => tipOf(alice)
	);
	await show(bob, 'Mira');
	await bob.until(`!!${cell('Inventory', 1, 'Qty')}`);
	ok('Bob, who may not press it, has no button', !(await bob.has('.detail .cell .btn')));

	// The ready-made Statuses count down by the room's clock.
	await show(gm, 'Bo');
	await gm.click('[aria-label="New field\'s name"]');
	await gm.write('Effects');
	await gm.click(await gm.place(`[...document.querySelectorAll('.detail form .select')].at(-1)`));
	await gm.click('.list:popover-open [role=option]|Table');
	await gm.click('.detail form .btn|Add field');
	await gm.click('.settings .btn|Statuses');
	await gm.until(`!!${field('Effects')}?.querySelector('th')`);
	await gm.type('[aria-label="New row in Effects"]', 'Haste');
	await gm.until(`!!${cell('Effects', 0, 'Left')}`);
	await gm.click(await gm.place(`${cell('Effects', 0, 'Left')}.querySelector('textarea')`));
	await gm.write('2');
	await gm.key('Enter');
	await gm.settled();
	for (const n of ['1', '0', '0']) {
		await gm.click('.clocks [aria-label="Turn: Next"]');
		await shows(gm, `a turn leaves ${n}`, said(cell('Effects', 0, 'Left')), n);
		await gm.settled();
	}

	// A new character has them from the start, also one that a player makes.
	await show(alice, 'Mira');
	await alice.click('.side .add button|Character');
	await alice.until(`document.activeElement?.classList.contains('name')`, 'a name to type');
	await alice.write('Wolf');
	await alice.key('Enter');
	await alice.click('.tree .thing|Wolf', 2);
	const wolf = `document.querySelector('.window[aria-label="Wolf"]')`;
	const heads = `[...(${wolf}?.querySelectorAll('th')??[])].map(e=>e.textContent.trim()).filter(Boolean).join()`;
	await shows(alice, 'its window has the table', heads, 'Name,Stacks,Left');
	await alice.unroll('Statuses');
	await alice.type('.detail [aria-label="New row in Statuses"]', 'Stun');
	await alice.click(await alice.place(`${cell('Statuses', 0, 'Left')}?.querySelector('textarea')`));
	await alice.write('1');
	await alice.key('Enter');
	await alice.settled();
	for (const n of [1, 2]) {
		await gm.click('.clocks [aria-label="Turn: Next"]');
		await gm.settled();
		await shows(alice, `turn ${n} leaves 0`, said(cell('Statuses', 0, 'Left')), '0');
	}
	await alice.shot('new-character');
	await gm.click('.clocks [aria-label="Turn: Back"]');
	await gm.click('.clocks [aria-label="Turn: Back"]');

	// Saved and opened anew, it all still works.
	await gm.settled();
	await byHand(gm, { t: 'export' });
	const saved = fileOf(gm);
	const again = await person('again', { h: 1000 });
	const copy = await cellar(again, {}, saved);
	await show(again, 'Mira');
	await shows(again, 'the clock stands where it did', turn, '4');
	await again.click(press('Eat of Healing potion'));
	await shows(again, 'its buttons work', said(cell('Inventory', 0, 'Qty')), '1');
	const left = said(cell('Statuses', 0, 'Left'));
	const was = Number(await again.js(left));
	ok('the turns had counted', was === 0, was);
	await again.click('.clocks [aria-label="Turn: Next"]');
	await shows(again, 'and its clock', turn, '5');
	// Two of HP, less one for each of four turns: the poison has no end of its own.
	await shows(again, 'with its rules', hp, '-2');
	await byHand(again, { t: 'export' });
	const twice = fileOf(again);
	const rules = (json: string) =>
		(json.match(/"(if|then|press|tick)": ?(\[[^\]]*\]|"[^"]*")/g) ?? []).length;
	ok('no rule was lost on the way', rules(twice) === rules(saved) && rules(saved) > 10, [
		rules(saved),
		rules(twice)
	]);
	ok('in a room of its own', copy.room !== room);
});

test('what a rule must not tell', async ({ person }) => {
	const gm = await person('gm', { h: 1000 });
	const bob = await person('bob', { h: 1000 });
	const { ids, room } = await cellar(gm, { bob });
	await show(gm, SECRET.name);
	await show(bob, 'Bo');
	const secret = said(field('HP'));
	const luck = said(field('Luck'));
	const told = () => leaked(bob, [...Object.values(SECRET), ids.Cultist, ids.Ritual]);

	// A hidden rule hears two Moves of his: neither its button nor its press tells him so.
	await bob.until(`!!document.querySelector(${J(press('Use Shout'))})`);
	ok(
		'one without dice is grey, as if nothing heard it',
		(await bob.js(grey('Use Shout'))) === 'true'
	);
	await bob.click(press('Use Shout'));
	await soon(
		'and says so',
		async () => (await bob.toast()) === 'It has no dice, and no rule hears it yet.',
		() => bob.toast()
	);
	const idle = await byHand(bob, { t: 'press', id: ids.Shout });
	ok('by hand it is refused in the same words', !!idle?.p.startsWith('It has no dice'), idle);
	ok('and nothing hidden ran', (await gm.js(secret)) === SECRET.hp, await gm.js(secret));
	ok('one with dice can be pressed', (await bob.js(grey('Roll Swing'))) === 'false');
	await bob.quiet();
	let since = bob.frames.length;
	await bob.click(press('Roll Swing'));
	await shows(gm, 'then the hidden rule runs', secret, String(Number(SECRET.hp) + 1));
	await soon(
		'and Bob reads his dice alone',
		async () => /^Bob: Bo · Swing: \(1D6\) → \d$/.test(await latest(bob)),
		() => bob.log()
	);
	await bob.quiet();
	const news = heard(bob, since);
	ok('in one message, with no change', news.length === 1 && !news[0].ops.length, news);
	ok('the GM reads all of it', (await latest(gm)).includes('Cultist: HP'), await latest(gm));

	// He writes one that reads the hidden one: by name there is no such thing, and by hand it fails.
	await bob.click('.detail [aria-label="Settings of Luck"]');
	await add(bob, 'Shout');
	await write(bob, 0, 'Do', 'Luck = Cultist!HP');
	await bob.key('Enter');
	await shows(
		bob,
		'the name says nothing to him',
		`${box(0, 'Do')}.querySelector('.error').textContent`,
		`That can't be read: nothing is called "Cultist!HP".`
	);
	await bob.key('Escape');
	const fieldsOf = (p: Person, name: string) =>
		JSON.parse(p.frames.find((f) => f.includes('"full"'))!).view.things.find(
			(t: { name: string }) => t.name === name
		).fields as { id: string; label: string }[];
	const idOf = (p: Person, name: string, label: string) =>
		fieldsOf(p, name).find((f) => f.label === label)!.id;
	const on = { id: ids.Bo, field: idOf(gm, 'Bo', 'Luck') };
	const spied = `@{${ids.Cultist}!${idOf(gm, SECRET.name, 'HP')}}`;
	const hers = { stands: { tab: 'main', box: { x: 0, y: 0, w: 96, h: 56 } } };
	const pasted = (label: string, rules: unknown) => ({
		t: 'addFields',
		id: ids.Bo,
		fields: [{ label, kind: 'number', value: 5, ...hers.stands, rules }]
	});
	await byHand(
		bob,
		pasted('Spy', [{ id: 's1', when: { press: `${ids.Shout}!` }, then: [`{GM}Spy = ${spied}`] }])
	);
	await bob.until(`!!${field('Spy')}`);
	// What he sent himself by hand names it, so from here on it is the number that must not come.
	since = bob.frames.length;
	await bob.click(press('Use Shout'));
	await soon(
		'it fails, and he reads why',
		async () => /the rule on Spy failed\./.test(await latest(bob)),
		() => bob.log()
	);
	ok('nothing changed', (await bob.js(said(field('Spy')))) === '5');
	const sums = [0, 1, 2, 3].map((n) => String(Number(SECRET.hp) + n));
	ok('and the number is nowhere', !leaked(bob, sums).length, leaked(bob, sums));

	// A hidden Move named by hand is refused as one that isn't there, and pasted in it is silent.
	const ritual = { press: `${ids.Ritual}!` };
	const [a, b] = [
		await byHand(bob, { t: 'addRule', ...on, when: ritual }),
		await byHand(bob, { t: 'addRule', ...on, when: { press: 'nowhere!' } })
	];
	ok('hidden or not there: the same answer', !!a && J(a) === J(b), [a, b]);
	await byHand(
		bob,
		pasted('Ear', [
			{ id: 'e1', when: ritual, then: ['Ear += 1'] },
			{ id: 'e2', when: { press: 'nowhere!' }, then: ['Ear += 1'] }
		])
	);
	await bob.until(`!!${field('Ear')}`);
	const view = bob.frames.filter((f) => f.includes('"Ear"')).at(-1)!;
	ok('he is not told which of the two is there', !view.includes(ids.Ritual), view);
	await bob.quiet();
	since = bob.frames.length;
	await byHand(gm, { t: 'press', id: ids.Ritual });
	await bob.quiet();
	ok('his rule stays silent', (await bob.js(said(field('Ear')))) === '5');
	ok('and he hears nothing', !heard(bob, since).length, heard(bob, since));

	// The GM's own rule on his sheet may read it: he sees what it changes and no more.
	await show(gm, 'Bo');
	await gm.click('.detail [aria-label="Settings of Luck"]');
	await gm.until(`document.querySelectorAll('.settings .rule').length>0`);
	await add(gm, 'Blast');
	await gm.until(`document.querySelectorAll('.settings .rule').length>1`);
	await write(gm, 1, 'Do', 'Luck += IF(Cultist!HP>45000,3,1)');
	await gm.key('Enter');
	await gm.settled();
	await byHand(gm, { t: 'press', id: ids.Blast });
	await shows(bob, 'it changes his Luck', luck, '4');
	await soon(
		'which he reads in the log',
		async () => /Bo: HP .*Luck 1 → 4/.test(await latest(bob)),
		() => bob.log()
	);
	await shows(
		bob,
		'its line hides what it reads',
		`${box(1, 'Do')}?.querySelector('textarea').value`,
		'Luck += IF(#REF!>45000,3,1)'
	);
	await bob.shot('hidden');
	ok('nothing of the GM was sent to Bob', !told().length, told());

	// Written by hand, what is wrong is refused with a reason, and nobody else's rules change.
	const own = { id: 'x', when: { press: `${ids.Shout}!` }, then: ['Many += 1'] };
	const first = JSON.parse(
		await bob.js(`JSON.stringify(document.querySelectorAll('.settings .rule').length)`)
	);
	const swing = { press: `${ids.Swing}!` };
	const wrong: Record<string, object> = {
		'a rule on a thing that is not his': { t: 'addRule', id: ids.Mira, field: 'hp', when: swing },
		'a rule on the room': { t: 'addRule', id: room, field: 'turn', when: swing },
		'a rule on a field that is not there': { t: 'addRule', id: ids.Bo, field: 'none', when: swing },
		'a rule on a column that is not there': { t: 'addRule', ...on, column: 'none', when: swing },
		'no cause': { t: 'addRule', ...on, when: {} },
		'two causes': { t: 'addRule', ...on, when: { ...swing, tick: 'x' } },
		'a rule that is not there': { t: 'ruleText', ...on, rule: 'none', text: '1' },
		'one that is not there to remove': { t: 'removeRule', ...on, rule: 'none' },
		'a row that is not there': { t: 'press', id: ids.Bo, field: on.field, row: 'x', column: 'y' },
		'thousands of rules': pasted(
			'Many',
			Array.from({ length: 5000 }, (_, i) => ({ ...own, id: `m${i}` }))
		),
		'thousands of lines': pasted('Many', [{ ...own, then: Array(5000).fill('Many += 1') }]),
		'a huge line': pasted('Many', [{ ...own, then: [`Many += ${'1+'.repeat(20_000)}1`] }]),
		"another's Move": { t: 'press', id: ids['Drink potion'] },
		'a hidden Move': { t: 'press', id: ids.Ritual }
	};
	for (const [what, m] of Object.entries(wrong)) {
		const why = await byHand(bob, m);
		ok(`${what} is refused with a reason`, typeof why === 'object' && !!why.p, why);
	}
	ok('none of them left a field', !(await bob.js(`!!${field('Many')}`)));
	ok('or a rule', (await bob.js(`document.querySelectorAll('.settings .rule').length`)) === first);
	ok('and still nothing was told', !told().length, told());
});

test('a finger reads what a button does', async ({ person }) => {
	const gm = await person('gm');
	const bob = await person('bob', { w: 390, h: 844, mobile: true });
	await cellar(gm, { bob });
	await bob.tap('[aria-label="Show the tree"]');
	await bob.tap('.tree .thing|Bo');
	await bob.until(`!!document.querySelector('.window')`);
	const at = (name: string) => `document.querySelector('.window [aria-label="${name}"]')`;
	const [nibble, apple, crumb] = ['Use Nibble', 'Bite of Apple', 'Bite of Crumb'];
	const sel = (name: string) => `.window [aria-label="${name}"]`;
	ok(
		'nothing is wider than the screen',
		!(await bob.js(`document.documentElement.scrollWidth>innerWidth`))
	);
	for (const name of [nibble, apple, crumb]) {
		const { width, height } = await bob.js(
			`(({width,height})=>({width,height}))(${at(name)}.getBoundingClientRect())`
		);
		ok(`${name} is as large as a finger`, width >= 40 && height >= 40, [width, height]);
	}
	const under = `${at(nibble)}.parentElement.querySelector('ul').textContent.trim()`;
	const does = await bob.js(under);
	ok('what a Move does stands under it', does === 'Bag: Qty -= 1 (if Name="Apple")', does);
	await bob.shot('touch');
	const told = async (what: string, line: string) =>
		soon(
			what,
			async () => (await latest(gm)) === line,
			() => gm.log()
		);
	await bob.tap(sel(nibble));
	await told('a tap uses it', 'Bob: Nibble · Bo: Bag Apple: Qty 5 → 4');
	await bob.tap(sel(apple));
	await told('and so in a row', 'Bob: Bite · Bag Apple · Bo: Bag Apple: Qty 4 → 3');

	// On a grey one a tap tells why, and so does a finger held on it.
	ok('one is grey', await bob.js(`${at(crumb)}.getAttribute('aria-disabled')==='true'`));
	await bob.tap(sel(crumb));
	await soon('a tap tells why', async () => (await bob.toast()).includes('conditions hold now'));
	const read = async (name: string, what: string) => {
		const spot = await bob.at(sel(name));
		await bob.touch(spot, spot, 700);
		await soon(
			`a finger held on ${name} reads it`,
			async () => (await tipOf(bob)).includes(what),
			() => tipOf(bob)
		);
	};
	await read(crumb, 'conditions hold now');

	// Held on one that would work, it only reads.
	await read(apple, 'Qty -= 1 (if Qty>0)');
	await bob.shot('held');
	await bob.settled();
	await gm.quiet();
	await told('letting go presses nothing', 'Bob: Bite · Bag Apple · Bo: Bag Apple: Qty 4 → 3');
	await bob.tap(sel(apple));
	await told('and the next tap does', 'Bob: Bite · Bag Apple · Bo: Bag Apple: Qty 3 → 2');
});
