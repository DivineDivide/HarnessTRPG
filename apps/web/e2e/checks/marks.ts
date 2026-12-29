import { apply } from 'engine/sync';
import { read } from '../../worker/say';
import { byHand, cellar, field, heard, leaked, said, show } from '../cellar';
import { ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;
const gm = (text: string) => `{GM}${text}`;
const rule = (id: string, press: string, does: string, cond = '') => ({
	...{ id, when: { press }, then: [gm(does)] },
	...(cond && { if: gm(cond) })
});
const points = (value: number, ...rules: object[]) => ({
	...{ id: 'hp', label: 'HP', kind: 'number', value },
	...(rules.length && { rules })
});
const token = (id: string, name: string, at: number[], hp: object, more: object = {}) => ({
	...{ id, kind: 'character', name, at, fields: [hp] },
	...more
});
const shot = rule('shot', 'shoot!', '@hp -= 1', '@_marked');

/**
 * Mira is Alice's and Bo is Bob's. Two Goblins stand beside an Ogre whose sheet is closed, and a
 * Cultist whom only the GM sees hears all that the players do.
 */
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ id: 'crypt', kind: 'room', name: 'Crypt' },
		fields: [
			{ id: 'aim', label: 'Aim', kind: 'formula', formula: gm('"At " & @{mill!_mark}'), value: '' }
		],
		holds: [
			{ id: 'shoot', kind: 'move', name: 'Shoot' },
			{ id: 'run', kind: 'move', name: 'Run' },
			{
				...{ id: 'mill', kind: 'scene', name: 'The mill', lead: 'all' },
				fields: [
					{ id: 'c', label: 'Columns', kind: 'number', value: 10 },
					{ id: 'r', label: 'Rows', kind: 'number', value: 7 }
				],
				holds: [
					token('mira', 'Mira', [1, 3], points(9)),
					token('bo', 'Bo', [8, 0], points(9, rule('step', 'run!', '@_across += 1'))),
					token('gob1', 'Goblin', [4, 1], points(6, shot), { owner: 'GM' }),
					token('gob2', 'Goblin', [6, 1], points(6, shot), { owner: 'GM' }),
					token('ogre', 'Ogre', [4, 5], points(20), { open: 'owner' }),
					token(
						'cult',
						'Cultist',
						[7, 5],
						points(
							45678,
							rule('c1', 'mill!_mark', '@hp += 1'),
							rule('c2', 'cave!_go', '@hp += 1'),
							shot
						),
						{ seen: 'gm' }
					),
					{ id: 'cave', kind: 'scene', name: 'The cellar', at: [0, 6] }
				]
			}
		]
	}
};

const face = (id: string) => `.window .map .thing[data-drop="${id}"]`;
const latest = async (p: Person) => (await p.log())[0];
/** Which tokens are drawn as marked. */
const aimed = (p: Person) =>
	p.js(
		`[...document.querySelectorAll('.window .map .cell:has(.aim) .thing')].map(e=>e.dataset.drop).sort().join()`
	);

test('tokens are measured, marked and moved, and a place is heard', async ({ person }) => {
	const carol = await person('gm', { h: 1000 });
	const alice = await person('alice', { w: 390, h: 844, mobile: true });
	const bob = await person('bob', { h: 1000 });
	const { ids } = await cellar(carol, { alice, bob }, J(file));
	const view = JSON.parse(carol.frames.find((f) => f.includes('"full"'))!).view;
	const goblins: string[] = view.things
		.filter((t: { name: string }) => t.name === 'Goblin')
		.map((t: { id: string }) => t.id);
	const everyone = [carol, alice, bob];
	/** The points of a thing, as its sheet shows them to the GM. */
	const hp = async (id: string) => {
		await carol.click(face(id));
		await carol.until(`!!(${field('HP')})`);
		return carol.js(said(field('HP')));
	};

	// The GM leads everyone to the mill, so its map is open for all.
	await byHand(carol, { t: 'go', id: ids['The mill'] });
	for (const p of everyone)
		await p.until(`!!document.querySelector('${face(ids.Mira)}')`, 'the map');

	// Bob measures from Bo, with the names offered as he types.
	await bob.click(face(ids.Bo));
	await bob.click(`[aria-label="New field's name"]`);
	await bob.write('Far');
	await bob.click(`[aria-label="New field's value"]`);
	await bob.write('=MAX(ABS(Across-Ogre!Across), ABS(Down-Ogre!Down))');
	await bob.key('Enter');
	const far = `(${field('Far')})?.querySelector('.value').textContent.trim()`;
	const reads = (p: Person, what: string, e: string, value: string) =>
		soon(
			`${p.name}: ${what}`,
			async () => (await p.js(e)) === value,
			() => p.js(e)
		);
	await reads(bob, 'the Ogre is five squares off', far, '5');
	await bob.click('[aria-label="Settings of Far"]');
	const box = `.settings .formula textarea`;
	await bob.click(box);
	await bob.key('ControlOrMeta+a');
	await bob.page.keyboard.type('=Ogre!');
	await bob.until(`!!document.querySelector('.hints [role=option]')`);
	const hints = await bob.js(
		`[...document.querySelectorAll('.hints [role=option]')].map(e=>e.textContent.trim())`
	);
	ok(
		'of a closed token its square is offered, and no field',
		hints.join() === 'Across,Down,Marked',
		hints
	);
	await bob.shot('names');
	await bob.key('Escape');
	await bob.key('Escape');
	await carol.drag(
		face(ids.Ogre),
		await carol.js(
			`(r=>[r.x+2.5*48,r.y+5.5*48])(document.querySelector('.window .map').getBoundingClientRect())`
		)
	);
	await reads(bob, 'and six once the GM has dragged it', far, '6');

	// By mouse, then by finger, then by key: one mark at a time, for everyone.
	await bob.click(face(goblins[1]));
	await bob.click('.detail .btn|Mark it');
	for (const p of everyone)
		await soon(
			`${p.name} sees which Goblin Bob marked`,
			async () => (await aimed(p)) === goblins[1],
			() => aimed(p)
		);
	await bob.shot('marked');
	await alice.shot('marked-phone');
	ok(
		'and it is read out as marked',
		(await bob.js(`document.querySelector('${face(goblins[1])}').ariaLabel`)) === 'Goblin, marked'
	);
	await alice.tap(face(ids.Ogre));
	await alice.tap('[aria-label="Show the detail"]');
	await alice.shot('phone-button');
	await alice.tap('.btn|Mark it');
	await soon(
		'and Alice marks the Ogre from her phone',
		async () => (await aimed(bob)) === ids.Ogre,
		() => aimed(bob)
	);
	await bob.js(`document.querySelector('${face(goblins[0])}').focus()`);
	await bob.key('Space');
	await bob.key('m');
	await soon(
		'and Bob the first Goblin by key',
		async () => (await aimed(carol)) === goblins[0],
		() => aimed(carol)
	);

	// Only that one is hit.
	await bob.click('.tree .thing|Shoot', 2);
	await bob.click('.window[aria-label=Shoot] .roll .btn');
	await soon(
		'one line tells of the one that was hit',
		async () => (await latest(bob)) === 'Bob: Shoot · Goblin: HP 6 → 5',
		() => bob.log()
	);
	ok('the marked Goblin is hit', (await hp(goblins[0])) === '5');
	ok('and the other isn’t', (await hp(goblins[1])) === '6');

	// Run moves Bo one square, and at the edge it stays on the map.
	await bob.click('.tree .thing|Run', 2);
	for (const line of ['Bob: Run · Bo: Across 9 → 10', 'Bob: Run']) {
		await bob.click('.window[aria-label=Run] .roll .btn');
		await soon(
			`it reads ${line}`,
			async () => (await latest(bob)) === line,
			() => bob.log()
		);
	}

	// Bob has HP hear the cellar, and leads the group there: one line, and one step to undo.
	await show(bob, 'Bo');
	await bob.click('[aria-label="Settings of HP"]');
	await bob.click('.settings .add button.select');
	const heardOf = await bob.js(
		`[...document.querySelectorAll('.list:popover-open [role=option]')].map(e=>e.textContent.trim())`
	);
	ok(
		'a rule may hear a mark and a place',
		[
			'A token is marked in The mill',
			'The group arrives in The mill',
			'The group arrives anywhere in The mill',
			'The group arrives in The cellar (The mill)'
		].every((x) => heardOf.includes(x)),
		heardOf
	);
	await bob.shot('causes');
	await bob.click('.list:popover-open [role=option]|The group arrives in The cellar (The mill)');
	const does = `[...document.querySelectorAll('.settings .rule')].at(-1)?.querySelectorAll('.formula')[1]?.querySelector('textarea')`;
	await bob.until(`document.querySelectorAll('.settings .rule').length===2&&!!${does}`);
	await bob.click(await bob.place(does));
	await bob.write('HP -= 2');
	await bob.key('Enter');
	await bob.settled();
	await bob.quiet();
	await alice.quiet();
	const since = alice.frames.length;
	await byHand(bob, { t: 'go', id: ids['The cellar'] });
	const led = 'leads the group to The cellar · Bo: HP 9 → 7';
	await soon(
		'Bob reads the arrival and what it did in one line',
		async () => (await latest(bob)) === `Bob: ${led}`,
		() => bob.log()
	);
	await soon(
		'and the GM what it did to the Cultist too',
		async () => (await latest(carol)).startsWith(`Bob: ${led} · Cultist: HP `),
		() => carol.log()
	);
	await alice.quiet();
	const lines = heard(alice, since).flatMap((m) => m.log ?? []);
	ok(
		'Alice was sent it once',
		lines.length === 1 && read(lines[0].text).includes('Bo: HP 9 → 7'),
		lines
	);
	await bob.click('[aria-label="Take back your last change"]');
	await show(bob, 'Bo');
	await soon(
		'one undo takes both back',
		async () => (await bob.js(said(field('HP')))) === '9',
		() => bob.js(said(field('HP')))
	);
	ok('no control of the browser’s own', !(await bob.native()).length, await bob.native());
});

test('what is hidden is marked, moved and led away from without a trace', async ({ person }) => {
	const carol = await person('gm');
	const bob = await person('bob');
	const { ids, room } = await cellar(carol, { bob }, J(file));
	const goblin = JSON.parse(carol.frames.find((f) => f.includes('"full"'))!).view.things.find(
		(t: { name: string }) => t.name === 'Goblin'
	).id;
	const mill = ids['The mill'];
	await byHand(carol, { t: 'go', id: mill });
	await byHand(carol, { t: 'add', parent: room, kind: 'scene' });
	const vault = JSON.parse(carol.frames.filter((f) => f.startsWith('{"t":"made"')).at(-1)!).id;
	await byHand(carol, { t: 'seen', id: vault, who: [] });
	await byHand(carol, { t: 'rename', id: vault, name: 'Vault' });
	await byHand(carol, { t: 'addField', id: ids.Cultist, label: 'Spot', text: '=Across*1000+Down' });
	await byHand(bob, { t: 'mark', id: goblin, on: true });
	await bob.until(`!!document.querySelector('.cell:has(.aim)')`);
	await bob.quiet();

	let since = bob.frames.length;
	const secretly = async (what: string, m: object) => {
		await byHand(carol, m);
		await carol.settled();
		ok(
			`Bob is sent nothing when the GM ${what}`,
			bob.frames.length === since,
			bob.frames.slice(since)
		);
		since = bob.frames.length;
	};
	const { Cultist } = ids;
	await secretly('marks the Cultist', { t: 'mark', id: Cultist, on: true });
	ok('his Goblin stays marked for him', (await aimed(bob)) === goblin);
	ok(
		'and the GM sees both',
		(await aimed(carol)) === [goblin, ids.Cultist].sort().join(),
		await aimed(carol)
	);
	await secretly('moves it', { t: 'move', id: Cultist, to: mill, x: 6, y: 6 });
	await secretly('leads the group to a hidden scene', { t: 'go', id: vault });
	await secretly('takes the mark off', { t: 'mark', id: Cultist, on: false });
	await secretly('marks it again', { t: 'mark', id: Cultist, on: true });

	// Bob asks for the Cultist's square by its id, and for what never was.
	const hp = { id: ids.Bo, field: view(bob, ids.Bo).fields[0].id };
	const ask = async (id: string) => {
		const why = [
			await byHand(bob, { t: 'mark', id, on: true }),
			await byHand(bob, { t: 'addRule', ...hp, when: { press: `${id}!_mark` } }),
			await byHand(bob, { t: 'addRule', ...hp, when: { press: `${id}!_go` } })
		];
		await byHand(bob, { t: 'addField', id: ids.Bo, label: 'Ask', text: `=@{${id}!_across}` });
		await bob.settled();
		const asked = view(bob, ids.Bo).fields.find((f: { label: string }) => f.label === 'Ask');
		await byHand(bob, { t: 'removeField', id: ids.Bo, field: asked.id });
		return J([why, asked.value, asked.why, asked.formula]).replaceAll(id, 'ID');
	};
	const nobody = await ask('nothinghere');
	ok('a hidden token answers as one that never was', (await ask(Cultist)) === nobody, nobody);
	ok('and a hidden scene', (await ask(vault)) === nobody);
	ok('which is refused', /That is gone/.test(nobody) && nobody.includes('#REF!'), nobody);

	await byHand(bob, { t: 'press', id: ids.Shoot });
	await soon(
		'his shot hits what he sees marked',
		async () => (await latest(bob)) === 'Bob: Shoot · Goblin: HP 6 → 5',
		() => bob.log()
	);
	await bob.quiet();
	const told = leaked(bob, ['Cultist', '4567', 'Vault', 'Spot']);
	ok('nothing Bob was sent tells of it', !told.length, told);
});

/** A thing as it stands on a page, from what the room sent it. */
function view(p: Person, id: string) {
	const all = p.frames.map((f) => JSON.parse(f));
	const full = all.filter((m) => m.t === 'full').at(-1).view;
	for (const m of all.slice(all.map((x) => x.t).lastIndexOf('full') + 1))
		for (const op of m.ops ?? []) apply(full, op);
	return full.things.find((t: { id: string }) => t.id === id);
}
