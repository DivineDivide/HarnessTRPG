import { byHand, cell, cellar, field, heard, said, SECRET, show, turn } from '../cellar';
import { ok, soon, test, type Person } from '../lib';

const NEXT = '.clocks [aria-label="Turn: Next"]';
const BACK = '.clocks [aria-label="Turn: Back"]';
/** Takes the focus out of every box, where a letter belongs to the text. */
const leave = (p: Person) => p.js(`document.activeElement.blur()`);
const shows = (p: Person, what: string, e: string, value: string) =>
	soon(
		`${p.name}: ${what}`,
		async () => (await p.js(e)) === value,
		() => p.js(e)
	);
/** What of the GM's is in what a page was sent. */
const told = (p: Person, since = 0) =>
	Object.values(SECRET).filter((s) => p.frames.slice(since).some((f) => f.includes(s)));

test('a clock is pressed, drives rules and goes back', async ({ person }) => {
	const gm = await person('gm', { h: 1000 });
	const alice = await person('alice', { h: 1000 });
	const bob = await person('bob', { dark: true });
	const { ids, room } = await cellar(gm, { alice, bob });
	await show(gm, 'Mira');
	await show(alice, 'Mira');
	await show(bob, 'Mira');
	const left = said(cell('Statuses', 0, 'Left'));
	const hp = said(field('HP'));

	// A turn, by mouse.
	await gm.quiet();
	await bob.quiet();
	let since = bob.frames.length;
	await gm.click(NEXT);
	for (const p of [gm, alice, bob]) {
		await shows(p, 'the turn moved', turn, '2');
		await shows(p, 'its rule took one off Left', left, '2');
	}
	await shows(alice, 'and one off HP', hp, '6');
	const line = 'Carol (GM): Turn 1 → 2 · Mira: HP 7/12 → 6/12, Statuses Poison: Left 3 → 2';
	const more = ` · Cultist: HP ${SECRET.hp} → ${Number(SECRET.hp) + 1}`;
	for (const p of [gm, alice, bob])
		await soon(
			`${p.name} reads it in one line`,
			async () => (await p.log())[0] === line + (p === gm ? more : ''),
			() => p.log()
		);
	await gm.shot('turn');

	// Of what the hidden one's rule did, Bob's page was sent nothing at all.
	await bob.quiet();
	const news = heard(bob, since);
	ok('Bob hears of a turn once', news.length === 1, news);
	const { ops, log } = news[0];
	const his = [room, ids.Mira];
	ok(
		'and only of what he sees change',
		ops.every((o: unknown) => his.some((id) => JSON.stringify(o).includes(id))),
		ops
	);
	ok('in one line of the log', log.length === 1, log);

	// A clock on the hidden one turns, and for Bob nothing happened.
	since = bob.frames.length;
	await byHand(gm, { t: 'next', id: ids.Cultist, field: 'doom', at: 1 });
	await bob.quiet();
	ok('a hidden clock turns in silence', !heard(bob, since).length, heard(bob, since));

	// What it drives, as far as each may know.
	const driven = async (p: Person) => {
		await p.click('.clocks .reading');
		const all = await p.js(
			`[...document.querySelectorAll('.clocks .drives li')].map(x=>x.textContent.trim()).join('|')`
		);
		await p.shot('drives');
		await p.key('Escape');
		return all as string;
	};
	ok(
		'the GM sees all it drives',
		(await driven(gm)) === 'Mira: HP|Mira: Statuses: Left|Cultist: HP'
	);
	ok('Alice what of it is hers', (await driven(alice)) === 'Mira: HP|Mira: Statuses: Left');
	ok('Bob none', (await driven(bob)) === 'No rule of yours hears it yet.');

	// By keys, for whoever may press it, and not while a letter is typed.
	await gm.click('.side input.name');
	await gm.key('n');
	await gm.key('ControlOrMeta+a');
	await gm.write('Mira');
	await leave(gm);
	await gm.settled();
	ok('a typed n is a letter', (await gm.js(turn)) === '2');
	await gm.key('n');
	await shows(gm, 'N turns it', turn, '3');
	await shows(bob, 'for all', turn, '3');
	await gm.key('b');
	await shows(gm, 'B turns it back', turn, '2');
	await gm.key('?');
	const listed = `[...document.querySelectorAll('[role=dialog] dt')].map(x=>x.textContent+' '+x.nextElementSibling.textContent).join('|')`;
	await gm.until(`!!document.querySelector('[role=dialog]')`);
	ok('the list under ? has them', /Turn: Next N\|Turn: Back B/.test(await gm.js(listed)));
	await gm.key('Escape');
	await leave(bob);
	await bob.key('n');
	await bob.key('?');
	await bob.until(`!!document.querySelector('[role=dialog]')`);
	ok('and Bob has neither', !/Turn/.test(await bob.js(listed)), await bob.js(listed));
	await bob.key('Escape');

	// Bob sees the reading alone, and the message by hand is refused.
	ok('Bob has no Next', !(await bob.has('.clocks .btn')) && !(await bob.has(NEXT)));
	for (const t of ['next', 'back']) {
		const why = await byHand(bob, { t, id: room, field: 'turn', at: 2 });
		ok(`${t} by Bob's hand is refused`, !!why?.p, why);
	}
	ok('and it stands still', (await gm.js(turn)) === '2');

	// Back takes back all the turn did but what someone has changed since.
	await alice.click(
		await alice.place(`${field('HP')}.querySelector('[aria-label="HP, one less"]')`)
	);
	await shows(gm, 'Alice changed it since', hp, '5');
	await gm.click(BACK);
	await shows(alice, 'the turn went back', turn, '1');
	await shows(alice, 'with what it counted', left, '3');
	await shows(alice, 'but not what is hers by now', hp, '5');
	await gm.click(BACK);
	await soon('there is no turn before the first', async () =>
		(await gm.toast()).includes('is at its first turn')
	);

	// Two press at once: neither has heard of the other when they do.
	for (const p of [gm, alice]) {
		await p.js(`window.held=[]`);
		await p.click(await p.place(`${field('Air')}.querySelector('[aria-label="Air: Next"]')`));
	}
	for (const p of [gm, alice]) {
		const sent = await p.js(
			`(all=>{window.held=null;all.forEach(m=>wire.send(m));return all})(held)`
		);
		const presses = sent.filter((m: string) => m.includes('"next"'));
		ok(`${p.name} pressed at 1`, presses.length === 1 && presses[0].includes('"at":1'), sent);
	}
	const air = `${field('Air')}?.querySelector('.reading').textContent.trim()`;
	for (const p of [gm, alice, bob]) {
		await shows(p, 'it moved once', air, '2');
		await p.settled();
		ok(`${p.name}: and once only`, (await p.js(air)) === '2', await p.js(air));
	}

	// Written by hand, what isn't there is refused, and what is stale does nothing.
	const wrong = {
		'a clock that is not there': { t: 'next', id: room, field: 'none', at: 1 },
		'a field that is no clock': { t: 'next', id: ids.Mira, field: 'hp', at: 5 },
		'a clock he may not see': { t: 'next', id: ids.Cultist, field: 'doom', at: 2 },
		'a thing that is not there': { t: 'back', id: 'nowhere', field: 'turn', at: 1 }
	};
	for (const [what, m] of Object.entries(wrong)) {
		const why = await byHand(bob, m);
		ok(`${what} is refused with a reason`, !!why?.p, why);
	}
	for (const at of [0, 99, -1, 'x', null, 1.5])
		await byHand(gm, { t: 'next', id: room, field: 'turn', at });
	ok('a reading nobody saw does nothing', (await gm.js(turn)) === '1', await gm.js(turn));

	ok('nothing of the GM was sent to Bob', !told(bob).length, told(bob));
	ok('or to Alice', !told(alice).length, told(alice));
	for (const p of [gm, alice, bob])
		ok(`${p.name}: no control of the browser's`, !(await p.native()).length, await p.native());
});

test('clocks by touch, on a phone', async ({ person }) => {
	const gm = await person('gm', { w: 390, h: 844, mobile: true });
	await cellar(gm, {});
	await gm.tap('[aria-label="Show the tree"]');
	await gm.until(`!!document.querySelector('.clocks')`);
	await gm.tap(NEXT);
	await shows(gm, 'a tap turns it', turn, '2');
	await gm.shot('phone');
	const small = `[...document.querySelectorAll('.clocks button')].filter(b=>b.getBoundingClientRect().height<40).length`;
	ok('each is as large as a finger', !(await gm.js(small)));
	await gm.tap('.clocks .reading');
	await gm.until(`!!document.querySelector('.drives:popover-open li')`);
	const out = `(r=>r.left<0||r.right>innerWidth)(document.querySelector('.drives:popover-open').getBoundingClientRect())`;
	ok('what it drives fits the screen', !(await gm.js(out)));
	await gm.shot('phone-drives');
	await gm.tap(BACK);
	await gm.tap(BACK);
	await shows(gm, 'and one takes it back', turn, '1');

	// Another clock is added as any field is.
	await gm.tap('[aria-label="Hide the tree"]');
	await gm.tap('[aria-label="Show the detail"]');
	await gm.until(`!!document.querySelector('.detail form')`);
	await gm.js(`document.querySelector('[aria-label="New field\\'s name"]').focus()`);
	await gm.write('Watch');
	await gm.tap('.detail form .select');
	await gm.tap('.list:popover-open [role=option]|Clock');
	await gm.tap('.detail form .btn|Add field');
	await soon(
		'it starts at 1',
		async () => (await gm.js(said(`${field('Watch')}?.querySelector('.reading')`))) === '1'
	);
});
