import { byHand, cellar, leaked, show } from '../cellar';
import { BOX, CHAT, ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;
const FATES = Array(4).fill('MID("-o+",1dF+2,1)').join('&');
const FACE = (n: number) => `(MID(@omens,${n},1)="+")-(MID(@omens,${n},1)="-")`;
const hears = (id: string, move: string, ...then: string[]) => ({
	...{ id, when: { press: `${move}!` }, then: then.map((l) => `{GM}${l}`) }
});

/**
 * Bo is Bob's. Cast throws four Fate dice into a text that a formula adds up, and Boon only
 * switches. The Wraith is hidden, and so is what it is called.
 */
const file = J({
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ id: 'camp', kind: 'room', name: 'Camp' },
		holds: [
			{
				...{ id: 'bo', kind: 'character', name: 'Bo', open: 'all' },
				fields: [
					{
						...{ id: 'omens', label: 'Omens', kind: 'text', value: 'oooo' },
						rules: [hears('a', 'cast', `@omens = ${FATES}`, '@omens = LEFT(@omens,4)&" = "&@sum')]
					},
					{
						...{ id: 'boons', label: 'Boons', kind: 'number', value: 0 },
						rules: [hears('b', 'boon', '@boons = 1-@boons')]
					},
					{
						...{ id: 'sum', label: 'Sum', kind: 'formula' },
						formula: `{GM}${[1, 2, 3, 4].map(FACE).join('+')}+@boons`
					}
				],
				holds: [
					{ id: 'cast', kind: 'move', name: 'Cast', fields: { Dice: '', Result: '{Sum}' } },
					{ id: 'boon', kind: 'move', name: 'Boon', fields: { Dice: '' } },
					{ id: 'pack', kind: 'backpack', name: 'Pack', open: 'all' }
				]
			},
			{ id: 'mira', kind: 'character', name: 'Mira', open: 'all' },
			{ id: 'rope', kind: 'item', name: 'Rope' },
			{ id: 'lamp', kind: 'item', name: 'Lamp' },
			{ id: 'wraith', kind: 'character', name: 'Wraith', seen: 'gm' }
		]
	}
});

const DETAIL = '.side .tabs button:first-child';
const latest = async (p: Person) => (await p.log())[0];
/** How many new lines a tab, or the shut pane, tells of. */
const news = (p: Person) =>
	p.js(`document.querySelector('.side .news')?.textContent.trim()??''`) as Promise<string>;
const reads = (p: Person, what: string, line: RegExp | string) =>
	soon(
		`${p.name} ${what}`,
		async () => {
			const now = (await latest(p)) ?? '';
			return typeof line === 'string' ? now === line : line.test(now);
		},
		() => p.log()
	);
const kind = (p: Person, name: string) => p.click(`.kinds button|${name}`);
/** A name in the newest line that has it, to press. */
const name = (text: string) =>
	`[...document.querySelectorAll('[role=log] button.link')].findLast(b=>b.textContent.trim()===${J(text)})`;

test('talk, dice and what is done, side by side', async ({ person }) => {
	const gm = await person('gm');
	const alice = await person('alice');
	const bob = await person('bob');
	const { ids } = await cellar(gm, { alice, bob }, file);
	await byHand(gm, { t: 'owner', id: ids.Mira, owner: 'alice' });
	const everyone = [gm, alice, bob];

	// A button whose rule rolls is a roll, and says what comes of it, not how.
	await show(bob, 'Bo');
	await bob.click('.tree .thing|Bo', 2);
	const cast = '.window [aria-label="Roll Cast"]';
	const under = (move: string) =>
		bob.js(
			`document.querySelector(${J(`.window [aria-label="${move}"]`)}).parentElement.querySelector('ul').innerText`
		);
	ok('Cast says what it rolls', (await under('Roll Cast')) === 'Rolls 4dF\nResult: Sum');
	ok('Boon is no roll', (await under('Use Boon')) === 'Boons changes');

	// With the detail in front, a roll passes over the playground, and the tab counts it.
	ok('nothing is new yet', (await news(alice)) === '', await news(alice));
	await bob.click(cast);
	await soon('the roll passes on Alice’s page', () => alice.has('.passing svg'));
	await reads(alice, 'reads it', /^Bob: Cast · Bo: .*1dF=/);
	await soon('her tab counts it', async () => (await news(alice)) === '1');
	await bob.click('.window [aria-label="Use Boon"]');
	await reads(alice, 'reads of the switch', 'Bob: Boon · Bo: Boons 0 → 1');
	ok('what is only done is not counted', (await news(alice)) === '1', await news(alice));
	await bob.click('[aria-label="Hide the detail"]');
	await gm.say('It is cold here.');
	await soon('the shut pane counts too', async () => (await news(bob)) !== '');
	await bob.click('[aria-label="Show the detail"]');

	// By keys: to the tab, along the switches, into the box.
	await alice.js(`document.querySelector('${CHAT}').focus()`);
	await alice.key('Enter');
	await soon('the chat opens, and nothing is new', async () => (await news(alice)) === '');
	await alice.js(`document.querySelector('.kinds button').focus()`);
	await alice.key('Enter');
	await soon('what was done is switched off', async () =>
		(await alice.log()).every((l) => !/Boon/.test(l))
	);
	for (let i = 0; i < 2; i++) {
		await alice.key('Tab');
		await alice.key('Enter');
	}
	const none = () => alice.js(`document.querySelector('.side .none')?.textContent.trim()`);
	ok('with all of it off it says so', (await none()) === 'Everything is switched off.');
	await alice.page.reload();
	await alice.until(`!!document.querySelector('${BOX}')`);
	ok('and so it stays after a reload', (await none()) === 'Everything is switched off.');
	for (const k of ['Action', 'Chat', 'Dice']) await kind(alice, k);
	await soon('all is back', async () => (await alice.log()).length >= 3);

	// The four faces, what was added to them, and the result by its name.
	await bob.click(CHAT);
	await bob.click(cast);
	const card = `[...document.querySelectorAll('[role=log] .dice[role=group]')].at(-1)`;
	await soon('a roll is drawn', async () => {
		const { dice, words, out } = await bob.js(
			`(c=>({dice:c.querySelectorAll('svg[viewBox="0 0 32 32"]').length,words:c.innerText,out:c.querySelector('.out').innerText.trim()}))(${card})`
		);
		return dice === 4 && /\+ 1/.test(words) && /^(0|[+−][1-5])$/.test(out);
	});

	// A name opens its thing, on one's own screen alone; what is gone is only a name.
	await byHand(gm, { t: 'move', id: ids.Rope, to: ids.Pack });
	await reads(alice, 'reads a move', 'Carol (GM): moves Rope from Camp to Pack');
	await alice.click(await alice.place(name('Rope')));
	await soon('the rope opens', () => alice.has('.window[aria-label=Rope]'));
	ok('for her alone', !(await bob.has('.window[aria-label=Rope]')));
	await alice.js(`${name('Pack')}.focus()`);
	await alice.key('Enter');
	await soon('and by key', () => alice.has('.window[aria-label=Pack]'));
	await byHand(gm, { t: 'remove', id: ids.Lamp });
	await reads(alice, 'reads that it is gone', 'Carol (GM): removes Lamp');
	ok('there is nothing to open', !(await alice.js(`!!${name('Lamp')}`)));

	// Taken back, its line is struck and no other is written; so it reads after a reload.
	const lines = (await alice.log()).length;
	await gm.click('.side [aria-label="Take back your last change"]');
	await reads(alice, 'sees it struck', 'Carol (GM): removes Lamp (taken back)');
	ok('in the same line', (await alice.log()).length === lines, await alice.log());
	await alice.page.reload();
	await reads(alice, 'still does later', 'Carol (GM): removes Lamp (taken back)');
	await gm.click('.side [aria-label="Do it again"]');
	await reads(alice, 'sees it stand again', 'Carol (GM): removes Lamp');

	// Said to all, to one, and as someone. What isn't for a person never reaches their page.
	await alice.type(BOX, 'I open 1 door.');
	for (const p of everyone) await reads(p, 'hears her', 'Alice: I open 1 door.');
	await gm.quiet();
	const since = gm.frames.length;
	await alice.choose('To', 'Bob');
	ok(
		'the box says who reads',
		(await alice.js(`document.querySelector('${BOX}').placeholder`)) === 'Only Bob reads this'
	);
	await alice.type(BOX, 'The ledger is mine');
	await reads(bob, 'hears a whisper', 'Alice to Bob only: The ledger is mine');
	await alice.choose('To', 'everyone');
	await alice.choose('As', 'Mira');
	await alice.type(BOX, 'Hush now');
	await reads(gm, 'hears Mira', 'Mira (Alice): Hush now');
	const heard = leaked(gm, ['ledger'], since);
	ok('the GM is sent nothing of the whisper', !heard.length, heard);

	await gm.click(CHAT);
	await gm.choose('As', 'Wraith');
	await gm.type(BOX, 'Who is there?');
	for (const p of [alice, bob]) await reads(p, 'hears a voice', 'Someone: Who is there?');
	const told = leaked(bob, ['Wraith', ids.Wraith]);
	ok('and nothing tells Bob whose', !told.length, told);
	await gm.type(BOX, '.rh 1d6');
	await reads(bob, 'hears that dice fell', 'Carol (GM): rolls in secret');

	// Dice that can't be read are never said aloud: they wait in the box, with why under it.
	const before = await latest(bob);
	await alice.click(BOX);
	await alice.write('CC<=50');
	const button = () => alice.js(`document.querySelector('.side .box .btn').textContent.trim()`);
	ok('the button says it is a roll', (await button()) === 'Roll', await button());
	await alice.key('Enter');
	await soon('why it was refused stands under it', async () =>
		/isn't dice/.test(
			await alice.js(`document.querySelector('.side form [role=alert]')?.innerText??''`)
		)
	);
	const box = () => alice.js(`document.querySelector('${BOX}').value`);
	ok('and it is there to mend', (await box()) === 'CC<=50', await box());
	ok('nobody heard of it', (await latest(bob)) === before, await latest(bob));
	await alice.click('[aria-label="Hide the detail"]');
	await alice.click('[aria-label="Show the detail"]');
	ok('it outlives the pane', (await box()) === 'CC<=50', await box());

	// A long talk ends at its end, and stays where someone reads further up.
	for (let i = 0; i < 25; i++) await byHand(bob, { t: 'say', text: `line ${i}` });
	const left = () =>
		alice.js(`(e=>e.scrollHeight-e.scrollTop-e.clientHeight)(document.querySelector('.lines'))`);
	await soon('the newest line is in sight', async () => (await left()) < 5, left);
	await alice.js(`document.querySelector('.lines').scrollTop=0`);
	await alice.quiet();
	await byHand(bob, { t: 'say', text: 'the last' });
	await reads(alice, 'has it', 'Bob: the last');
	ok(
		'but what she reads does not move',
		(await alice.js(`document.querySelector('.lines').scrollTop`)) === 0
	);
	for (const p of everyone) ok('no control is the browser’s', !(await p.native()).length);
});

test('the chat under a finger', async ({ person }) => {
	const gm = await person('gm');
	const bob = await person('bob', { w: 390, h: 844, mobile: true });
	const { ids } = await cellar(gm, { bob }, file);
	await gm.say('4dF+2');
	await soon('a roll passes over the playground', () => bob.has('.passing svg'));
	await bob.shot('passing');
	await byHand(gm, { t: 'move', id: ids.Rope, to: ids.Pack });
	await bob.tap('[aria-label="Show the detail"]');
	await bob.tap(CHAT);
	await reads(bob, 'reads the move', 'Carol (GM): moves Rope from Camp to Pack');
	const wide = () => bob.js(`document.documentElement.scrollWidth<=innerWidth`);
	ok('nothing is wider than the screen', await wide());
	for (const [what, where] of [
		['a switch', '.kinds button'],
		['the tab', CHAT],
		['the box', BOX],
		['its button', '.side .box .btn']
	]) {
		const height = await bob.js(
			`document.querySelector('${where}').getBoundingClientRect().height`
		);
		ok(`${what} is as large as a finger`, height >= 42, height);
	}
	await bob.tap('.kinds button|Dice');
	await soon('a tap switches a kind off', async () =>
		(await bob.log()).every((l) => !/4dF/.test(l))
	);
	await bob.tap('.kinds button|Dice');
	await bob.tap(BOX);
	await bob.write('Here!');
	await bob.shot('chat');
	await bob.tap('.side .box .btn');
	await reads(gm, 'hears him', 'Bob: Here!');
	const [x, y] = await bob.place(name('Rope'));
	await bob.touch([x, y], [x, y]);
	await soon(
		'a name opens its thing, and the pane is out of its way',
		async () => (await bob.has('.window[aria-label=Rope]')) && !(await bob.has(DETAIL))
	);
});
