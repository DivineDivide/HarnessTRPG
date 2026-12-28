import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, Server } from '../../../mcp/testing/claude';
import { byHand, cellar, heard, leaked, SECRET } from '../cellar';
import { BASE, ok, soon, test, type Person } from '../lib';

// One after the other, since Vite builds the server for one at a time.
test.describe.configure({ mode: 'default' });

const room = (p: Person) => p.click('.tree .thing|Cellar');
const button = (text: string) => `.detail button|${text}`;
const asking = `.ask[aria-label]`;
const card = (p: Person) =>
	p.js(`document.querySelector('${asking}')?.innerText.replace(/\\s+/g,' ')??''`);
const holds = (p: Person, name: string) =>
	p.js(
		`[...document.querySelectorAll('.tree .thing')].some(e=>e.textContent.trim()===${JSON.stringify(name)})`
	) as Promise<boolean>;

/** Lets this person's Claude in by the page, and starts the server that Claude would. */
async function letIn(p: Person) {
	if (await p.has('[aria-label="Show the tree"]')) await p.tap('[aria-label="Show the tree"]');
	await room(p);
	if (await p.has('[aria-label="Show the detail"]')) await p.tap('[aria-label="Show the detail"]');
	await p.click(button('Let your agent in'));
	await p.until(`document.querySelectorAll('.detail ol code').length===2`, 'the link');
	const [command, link] = await p.js(
		`[...document.querySelectorAll('.detail ol code')].map(e=>e.textContent)`
	);
	ok('the page says how to add the server', command.includes('harness-trpg-mcp'), command);
	await p.shot('claude-link');
	const server = await Server.start();
	return { link: link as string, server };
}
const told = async (server: Server, tool: string, args: object = {}) => {
	const r = await server.tool(tool, args);
	return `${r.isError ? 'refused: ' : ''}${r.text}`;
};
/** What the site answers a socket asked for with these headers. */
const knock = (path: string, headers: Record<string, string>) =>
	new Promise<number>((done) => {
		const ask = request(new URL(path, BASE), {
			headers: {
				Connection: 'Upgrade',
				Upgrade: 'websocket',
				'Sec-WebSocket-Version': '13',
				'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
				...headers
			}
		});
		ask.on('response', (r) => (r.resume(), done(r.statusCode!)));
		ask.on('upgrade', (_, socket) => (socket.destroy(), done(101)));
		ask.on('error', () => done(0));
		ask.end();
	});

test('a player’s Claude drafts, and a GM agrees or not', async ({ person }) => {
	const carol = await person('gm', { h: 900 });
	const bob = await person('bob', { h: 900 });
	const alice = await person('alice', { w: 390, h: 844, mobile: true });
	const everyone = [carol, bob, alice];
	const { id, ids } = await cellar(carol, { alice, bob });

	const { link, server } = await letIn(bob);
	const key = link.split('#')[1];
	ok('the link is the room’s, with a key after #', /\/r\/\w+#[0-9a-f]{64}$/.test(link), link);
	const joined = await told(server, 'join', { link });
	ok('his Claude is in, as him', /You work for Bob, a player/.test(joined), joined);
	ok('and Bo is his to change', /Bo \(character; this person’s own/.test(joined), joined);
	await bob.click(button('Done'));
	ok('the link is shown once', !(await bob.js(`document.body.innerText.includes('${key}')`)));

	// He asks for a rope and two torches. Until it is applied, not one message reaches a page.
	await Promise.all(everyone.map((p) => p.quiet()));
	const before = everyone.map((p) => p.frames.length);
	const give = {
		changes: [
			{ do: 'add', kind: 'item', name: 'Rope', in: 'Bo' },
			{ do: 'add', kind: 'item', name: 'Torches', in: 'Bo', fields: { Left: 2 } }
		]
	};
	const drafted = await told(server, 'edit_things', give);
	ok('the draft says what it does', /adds Rope to Bo\n.*adds Torches to Bo/.test(drafted), drafted);
	ok(
		'it reads as if done',
		/Left \(number\): 2/.test(await told(server, 'read', { thing: 'Torches' }))
	);
	await Promise.all(everyone.map((p) => p.quiet()));
	ok(
		'no page hears of a draft, not even that there is one',
		everyone.every((p, i) => p.frames.length === before[i]),
		everyone.map((p, i) => p.frames.slice(before[i]))
	);

	await told(server, 'apply', { asked: 'Give me a rope and two torches' });
	await carol.until(`!!document.querySelector('${asking}')`, 'the asking');
	const said = await card(carol);
	ok(
		'the GM reads who asks, for what, and what would change',
		/Bob’s agent asks Give me a rope and two torches adds Rope to Bo adds Torches to Bo/i.test(
			said
		),
		said
	);
	await carol.shot('claude-asks');
	ok('Bob has none yet', !(await holds(bob, 'Rope')) && !(await holds(carol, 'Rope')));
	ok('Alice hears nothing of it', !heard(alice, before[2]).length, heard(alice, before[2]));
	await soon('Bob sees that it waits', () =>
		bob.js(`document.querySelector('.detail').innerText.includes('Waits for a GM')`)
	);
	await bob.shot('claude-waits');

	// Put off, it stays small, and opens again.
	await carol.click(`${asking} button|Later`);
	ok('later is a small button', !(await carol.has(asking)));
	await carol.click('button.small');
	await carol.click(`${asking} button|Turn down`);
	await soon('it is gone from the GM’s page', async () => !(await carol.has(asking)));
	await soon('Bob is told', async () => /turned down/i.test(await bob.toast()));
	ok('and nothing changed', !(await holds(carol, 'Rope')));
	const heardNo = await told(server, 'read');
	ok('his Claude hears it', /The GM turned down what you asked for/.test(heardNo), heardNo);
	ok('once', !/turned down/.test(await told(server, 'read')));

	// Asked again, and agreed to.
	await told(server, 'edit_things', give);
	await told(server, 'apply', { asked: 'Please, the rope and torches' });
	await carol.click(`${asking} button|Apply`);
	await soon('Bo has them', () => holds(bob, 'Rope'));
	const line = (await carol.log())[0];
	ok('the log names Bob and his Claude', /Bob: with an agent: adds Rope to Bo/.test(line), line);
	await carol.shot('claude-applied');
	const heardYes = await told(server, 'review');
	ok('his Claude hears that too', /The GM applied/.test(heardYes), heardYes);
	await room(carol);
	await carol.key('ControlOrMeta+z');
	await soon('one undo takes all of it back', async () => !(await holds(bob, 'Rope')));

	// The Cultist is hidden: by name, by id, and in a formula that a GM agrees to.
	const { id: hidden, name, hp, ritual, doom } = SECRET;
	const from = server.said.length;
	for (const thing of [name, `id:${ids[name]}`])
		ok(
			`${thing} is not there`,
			/There is nothing called/.test(await told(server, 'read', { thing }))
		);
	const spy = { field: 'Spy', add: 'formula', formula: `=${name}!HP + 1` };
	await told(server, 'edit_fields', { thing: 'Bo', fields: [spy] });
	await told(server, 'apply', { asked: 'A little formula' });
	await carol.click(`${asking} button|Apply`);
	await soon('it lands', async () =>
		/no answer/.test(await told(server, 'read', { thing: 'Bo', field: 'Spy' }))
	);
	const known = server.said.slice(from);
	ok(
		'its server was told no secret',
		![hp, String(+hp + 1), ritual, doom].some((x) => known.includes(x))
	);
	ok('nor was Bob’s page', !leaked(bob, [hp, String(+hp + 1), ritual, doom, hidden]).length);

	// By hand, Bob can't agree to his own.
	const fields = [
		{ field: 'HP', value: 1 },
		{ field: 'Kit', add: 'table' },
		{ field: 'Arm', add: 'choice', from: 'Bo!Kit' }
	];
	await told(server, 'edit_fields', { thing: 'Bo', fields });
	await told(server, 'arrange', { thing: 'Bo', place: [{ what: 'HP', x: 2, y: 2 }] });
	await told(server, 'apply', { asked: 'x' });
	await carol.until(`!!document.querySelector('${asking}')`, 'the asking');
	const named = await card(carol);
	ok('the GM reads which table a list draws on', named.includes('Arm now draws on Bo: Kit'), named);
	ok('and what gets another place', /another look or place for HP\b/.test(named), named);
	await carol.shot('claude-asks-names');
	const full = carol.frames.filter((f) => f.includes('"asked":"x"')).at(-1)!;
	const draft = /"id":"([\w-]{36})"/.exec(full)![1];
	const no = await byHand(bob, { t: 'settle', id: draft, apply: true });
	ok('a player can’t agree for the GM', no?.p === 'Only the GM can do that.', no);
	await bob.click(button('Take it back'));
	await soon('Bob takes it back by his page', async () => !(await carol.has(asking)));

	// A key is for this room, from no page of another site, and ends when he says so.
	const ws = `/api/rooms/${id}/ws`;
	const auth = { Authorization: `Bearer ${key}` };
	ok(
		'another site’s page can’t use the key',
		(await knock(ws, { ...auth, Origin: 'https://evil.example' })) === 403
	);
	ok('nor open any other address with it', (await knock(`/api/rooms/${id}`, auth)) !== 101);
	ok('a bridge can', (await knock(ws, auth)) === 101);
	const wrong = `${key.slice(0, -1)}${key.endsWith('0') ? 1 : 0}`;
	const other = await Server.start();
	const shut = await told(other, 'join', { link: link.replace(key, wrong) });
	ok(
		'one letter wrong opens nothing',
		/^refused: This key opens no room any more/.test(shut),
		shut
	);
	ok(
		'no key was ever said by a server',
		![server, other].some((s) => s.said.includes(key.slice(0, 63)))
	);
	ok('or sent to anyone but Bob', !leaked(carol, [key]).length && !leaked(alice, [key]).length);

	await room(bob);
	await bob.click(button('Turn it off'));
	await bob.until(
		`!!${`[...document.querySelectorAll('.detail button')].find(e=>e.textContent.trim()==='Let your agent in')`}`
	);
	const off = await told(server, 'read');
	ok('turned off, it says so plainly', /^refused: This key opens no room.*new link/.test(off), off);
	ok('no control of the browser’s own', !(await carol.native()).length, await carol.native());
	await Promise.all([server.stop(), other.stop()]);
});

test('a GM’s Claude changes the room at once', async ({ person }) => {
	const carol = await person('gm', { w: 390, h: 844, mobile: true });
	const bob = await person('bob');
	await cellar(carol, { bob });
	const { link, server } = await letIn(carol);
	const joined = await told(server, 'join', { link });
	ok('it sees what the GM does', joined.includes(SECRET.name), joined);
	await told(server, 'edit_things', {
		changes: [
			{ do: 'rename', thing: 'Mira', name: 'Mirabel' },
			{ do: 'rename', thing: SECRET.name, name: 'Priest' }
		]
	});
	const from = bob.frames.length;
	await told(server, 'apply', { asked: 'new names' });
	await soon('it is in the room', () => holds(bob, 'Mirabel'));
	const line = (await bob.log())[0];
	ok('one line, without what is hidden', /with an agent: Mira is now Mirabel$/.test(line), line);
	ok('nor is that sent', !leaked(bob, ['Priest', SECRET.name], from).length);
	ok('undone from Claude', /Taken back/.test(await told(server, 'undo')));
	await soon('all of it', async () => (await holds(bob, 'Mira')) && !(await holds(bob, 'Mirabel')));

	// On a phone too, what a player's Claude asks lies over whatever is open.
	const his = await letIn(bob);
	await told(his.server, 'join', { link: his.link });
	const fields = Array.from({ length: 30 }, (_, i) => ({
		field: `Something with a rather long name ${i + 1}`,
		add: 'number',
		value: i
	}));
	await told(his.server, 'edit_fields', { thing: 'Bo', fields });
	await told(his.server, 'apply', { asked: 'Thirty numbers, please. '.repeat(12) });
	await carol.until(`!!document.querySelector('${asking}')`, 'the asking');
	await carol.shot('claude-asks-phone');
	const box = await carol.js(
		`(b=>[b.left,b.top,innerWidth-b.right,innerHeight-b.bottom])(document.querySelector('${asking}').getBoundingClientRect())`
	);
	ok('the card stays on the screen', Math.min(...box) >= 0, box);
	await carol.tap(`${asking} button|Apply`);
	await soon('agreed by a finger', async () => !(await carol.has(asking)));
	ok('none of the browser’s own controls', !(await carol.native()).length, await carol.native());
	await Promise.all([server.stop(), his.server.stop()]);
});

test('a GM prepares in a campaign folder, and brings a list into the room', async ({ person }) => {
	const carol = await person('gm', { h: 900 });
	const bob = await person('bob');
	await cellar(carol, { bob });
	const { link, server: first } = await letIn(carol);
	await first.stop();

	const top = mkdtempSync(join(tmpdir(), 'campaigns-'));
	const made = spawnSync(process.execPath, [build(), 'new', 'mine'], { cwd: top });
	ok('one command makes the folder', made.status === 0, String(made.stderr));
	const server = await Server.start(process.execPath, [build()], join(top, 'mine'));
	const file = join(top, 'mine', 'data', 'beasts.csv');
	const write = (hp: number) =>
		writeFileSync(file, `Name,HP,Attack\nMudcrawler,${hp},"Bite, claw"\nReedstalker,18,Spear\n`);
	write(12);
	await told(server, 'join', { link });
	const list = { file, thing: SECRET.name, table: 'Beasts' };
	await told(server, 'edit_fields', {
		thing: SECRET.name,
		fields: [{ field: 'Beasts', add: 'table' }]
	});
	const from = bob.frames.length;
	const loaded = await told(server, 'load', list);
	ok('its rows are in the draft', /2 rows: 2 new, 0 changed/.test(loaded), loaded);
	await told(server, 'apply', { asked: 'Load my beasts' });
	await carol.click(`.tree .thing|${SECRET.name}`);
	await soon('the GM reads them on the page', () =>
		carol.js(
			`[...document.querySelectorAll('.detail input,.detail textarea')].some(e=>e.value==='Mudcrawler')`
		)
	);
	await carol.shot('claude-loaded');

	write(9);
	const again = await told(server, 'load', list);
	ok('loaded again, only what differs changes', /Mudcrawler: HP 12 → 9\n/.test(again), again);
	await told(server, 'discard');
	const open = await told(server, 'load', { ...list, thing: 'Bo', table: 'Bag' });
	ok('a table that players read is left alone', /^refused: Players can see/.test(open), open);
	await bob.quiet();
	ok(
		'and Bob’s page was sent nothing of it',
		!leaked(bob, ['Mudcrawler', 'Reedstalker', 'Beasts'], from).length
	);
	await server.stop();
	rmSync(top, { recursive: true });
});
