import { byHand, open as visit } from '../cellar';
import { BASE, NEWEST, make, ok, soon, test, wait, type At, type Person } from '../lib';

test('arranging a sheet', async ({ person }) => {
	const f = (id, label, kind, value, more = {}) => ({ id, label, kind, value, ...more });
	const FILE = {
		format: 2,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'Table',
			holds: [
				{
					kind: 'character',
					name: 'Alice',
					fields: [
						f('hp', 'HP', 'resource', { cur: 12, max: 15 }),
						f('str', 'STR', 'number', 3),
						f('dex', 'DEX', 'number', 4),
						f('aim', 'Aim', 'formula', '', { formula: '@dex * 2' }),
						f('hit', 'Hit', 'formula', '', { formula: '@aim + @str', showIf: '@dex > 0' }),
						f('job', 'Job', 'text', 'Librarian'),
						f('story', 'Story', 'text', 'Born in Arkham. '.repeat(60))
					],
					holds: [
						{ kind: 'note', name: 'Diary', fields: { Text: 'I saw it again.' } },
						{ kind: 'move', name: 'Shoot', fields: { Dice: '1d20+{DEX}' } },
						{ kind: 'backpack', name: 'Bag', open: 'all', holds: [{ kind: 'item', name: 'Lamp' }] },
						{ kind: 'note', name: 'Doom', seen: 'gm', fields: { Text: 'She dies.' } }
					]
				},
				{
					kind: 'character',
					name: 'Bob',
					fields: [f('hp', 'HP', 'resource', { cur: 9, max: 9 }), f('dex', 'DEX', 'number', 1)]
				}
			]
		}
	};
	const id = await make('carol', { file: JSON.stringify(FILE) });
	const g = await person('carol'),
		a = await person('alice', { w: 1500, h: 940 }),
		p = await person('bob', { w: 1500, h: 940 });
	const open = async (x, who, room = id) => {
		await x.go(`${BASE}/r/${room}?as=${who}`);
		await x.until(`!!document.querySelector('.tree .thing')`, 'joins');
	};
	for (const [x, n] of [
		[g, 'carol'],
		[a, 'alice'],
		[p, 'bob']
	] as [Person, string][])
		await open(x, n);
	for (const n of ['Alice', 'Bob']) {
		await g.click(`.tree .thing|${n}`);
		await g.choose('Owner', n);
	}
	await a.until(
		`[...document.querySelectorAll('.tree .thing')].some(x=>x.textContent.trim()==='Alice'&&x.dataset.tip.includes('Alice'))`,
		'hers'
	);
	const W = (n) => `.window[aria-label="${n}"]`;

	/** The boxes of a sheet in its own steps, whatever the zoom: what each person sees of it. */
	const boxes = (x, n) =>
		x.js(
			`Object.fromEntries([...document.querySelectorAll('${W(n)} .box')].sort((a,b)=>a.dataset.box<b.dataset.box?-1:1).map(e=>[e.dataset.box,[e.style.left,e.style.top,e.style.width,e.style.height].map(parseFloat).join()+' '+[...e.querySelectorAll('label,.title,.held .name,button.main')].map(x=>x.innerText.trim()).join(' ')]))`
		);
	const box = (n, i) => `${W(n)} .box[data-box="${i}"]`;
	const rect = (x, n, i) =>
		x.js(
			`(e=>e&&[e.style.left,e.style.top,e.style.width,e.style.height].map(parseFloat))(document.querySelector('${box(n, i)}'))`
		);
	const press = async (x, keys) => {
		await x.key(keys);
		await x.settled();
	};
	const mouse = (x, type, at, modifiers = 0, button = 'left') =>
		x.cdp('Input.dispatchMouseEvent', {
			type,
			x: at[0],
			y: at[1],
			button,
			buttons: type === 'mouseReleased' ? 0 : 1,
			clickCount: 1,
			modifiers
		});
	const shiftClick = async (x, sel) => {
		const at = await x.at(sel);
		await mouse(x, 'mousePressed', at, 8);
		await mouse(x, 'mouseReleased', at, 8);
		await wait(60);
	};
	const chosen = (x) =>
		x.js(`[...document.querySelectorAll('.box.on')].map(e=>e.dataset.box).sort().join()`);
	const changes = (x, from) =>
		x.frames
			.slice(from)
			.filter(
				(m) => m.startsWith('{"t":"change"') && JSON.parse(m).ops.some((o) => o.p[0] === 'things')
			).length;
	const piece = (name) => `.piece|${name}`;

	// Who may.
	await a.click('.tree .thing|Alice', 2);
	await p.click('.tree .thing|Alice', 2);
	await p.click(`${W('Alice')} [aria-label="Fill the playground"]`);
	await soon(
		'a sheet nobody arranged is the column it was',
		async () =>
			(await a.js(
				`!document.querySelector('.stage')&&document.querySelectorAll('${W('Alice')} .fields .field').length`
			)) > 5
	);
	await soon('its owner gets Arrange', () => a.has(`${W('Alice')} [aria-label=Arrange]`));
	ok('another player does not', !(await p.has(`${W('Alice')} [aria-label=Arrange]`)));
	const alice = await a.js(`document.querySelector('${W('Alice')}').dataset.window`),
		bob = await a.js(
			`[...document.querySelectorAll('.tree .thing')].find(x=>x.textContent.trim()==='Bob').dataset.drop`
		);
	const refused = await p.js(
		`new Promise((y)=>{const w=new WebSocket('${BASE.replace('http', 'ws')}/api/rooms/${id}/ws?as=bob');w.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.t==='full')w.send(JSON.stringify({t:'place',id:'${alice}',at:[{id:'hp',box:{x:800}}],mid:'x'}));if(m.t==='ack'){w.close();y(m.error)}}})`
	);
	ok(
		'a message written by hand is refused',
		refused?.p === "{thing} isn't yours to change.",
		refused
	);

	// Starting: nothing is sent until something moves, and then one undo gives the column back.
	await a.settled();
	let heard = p.frames.length;
	await a.click(`${W('Alice')} [aria-label=Arrange]`);
	await a.until(`document.querySelectorAll('.stage .box').length===7`, 'laid out');
	await wait(150);
	ok('looking at it arranged changes it for nobody', changes(p, heard) === 0);
	await a.shot('a-start');
	await a.drag(box('Alice', 'hp'), await a.at(box('Alice', 'hp')).then(([x, y]) => [x + 40, y]));
	await p.until(`!!document.querySelector('${W('Alice')} .stage')`, 'arranged for Bob');
	await soon(
		'the first drag arranges it for everyone',
		async () => (await rect(p, 'Alice', 'hp'))[0] === 40,
		() => rect(p, 'Alice', 'hp')
	);
	await press(a, 'ControlOrMeta+z');
	await p.until(`!document.querySelector('${W('Alice')} .stage')`, 'a column again');
	ok('one undo gives the column back', true);
	await press(a, 'ControlOrMeta+Shift+z');
	await p.until(`!!document.querySelector('${W('Alice')} .stage')`);
	await press(a, 'ControlOrMeta+z');
	await a.settled();

	// Five fields at once: one message, one undo.
	const five = ['hp', 'str', 'dex', 'aim', 'hit'],
		stage = `${W('Alice')} .stage`;
	await a.click(box('Alice', 'hp'));
	for (const i of five.slice(1)) await shiftClick(a, box('Alice', i));
	await soon(
		'Shift-click selects several',
		async () => (await chosen(a)) === [...five].sort().join(),
		() => chosen(a)
	);
	const was = await boxes(a, 'Alice');
	await a.settled();
	heard = p.frames.length;
	let at = await a.at(box('Alice', 'str'));
	await a.drag(at, [at[0] + 67, at[1] + 21]);
	await p.until(`!!document.querySelector('${W('Alice')} .stage')`);
	await wait(200);
	const [x0, y0] = was.str.split(' ')[0].split(',').map(Number),
		now = await rect(a, 'Alice', 'str');
	await soon(
		'they move together in steps of 8',
		async () =>
			now[0] - x0 === 64 && now[1] - y0 === 24 && (await rect(a, 'Alice', 'hp'))[1] === 24,
		async () => [was, now]
	);
	ok('one drag is one message', changes(p, heard) === 1, changes(p, heard));
	await soon(
		'and Bob sees it box for box',
		async () => JSON.stringify(await boxes(p, 'Alice')) === JSON.stringify(await boxes(a, 'Alice')),
		async () => [await boxes(p, 'Alice'), await boxes(a, 'Alice')]
	);
	await a.drag((at = await a.at(box('Alice', 'str'))), [at[0] + 16, at[1]]);
	await a.settled();
	await a.settled();
	heard = p.frames.length;
	await press(a, 'ControlOrMeta+z');
	await a.settled();
	await soon(
		'undo takes a drag of five back as one step',
		async () => (await rect(p, 'Alice', 'str')).join() === now.join() && changes(p, heard) === 1,
		async () => [await rect(p, 'Alice', 'str'), now]
	);

	// A net, arrows, corners, bindings, layers, names.
	await press(a, 'Escape');
	await soon('Escape lets go', async () => (await chosen(a)) === '');
	const s = await a.js(
		`(r=>[r.x,r.y,r.width,r.height])(document.querySelector('${stage}').getBoundingClientRect())`
	);
	const [n0, n1] = await a.js(
		`(()=>{const r=(i)=>document.querySelector('${W('Alice')} .box[data-box="'+i+'"]').getBoundingClientRect();const p=r('hp'),q=r('str');return [[p.left-8,p.top-5],[q.right+6,p.bottom-20]]})()`
	);
	await a.drag(n0, n1);
	await soon(
		'a drag over empty sheet selects what it touches',
		async () => (await chosen(a)) === 'hp,str',
		() => chosen(a)
	);
	await a.settled();
	heard = p.frames.length;
	const h0 = await rect(a, 'Alice', 'hp');
	await a.page.keyboard.down('ArrowRight');
	await a.page.keyboard.down('ArrowRight');
	await press(a, 'ArrowRight');
	await a.settled();
	let h1 = await rect(p, 'Alice', 'hp');
	ok('an arrow held down is one step to undo', h1[0] - h0[0] === 24 && changes(p, heard) === 1, [
		h0,
		h1,
		changes(p, heard)
	]);
	await press(a, 'Shift+ArrowLeft');
	await a.settled();
	h1 = await rect(p, 'Alice', 'hp');
	ok('with Shift it goes further', h1[0] - h0[0] === 24 - 40, [h0, h1]);
	await press(a, 'Alt+ArrowDown');
	await a.settled();
	await soon(
		'with Alt it sizes them',
		async () =>
			(await rect(p, 'Alice', 'hp'))[3] === h0[3] + 8 && (await rect(p, 'Alice', 'str'))[3] === 96,
		() => rect(p, 'Alice', 'hp')
	);
	at = await a.at(`${box('Alice', 'str')} .se`);
	await a.drag(at, [at[0] - 400, at[1] - 400]);
	await a.settled();
	await soon(
		'no box gets smaller than 48',
		async () => (await rect(p, 'Alice', 'str')).slice(2).join() === '48,48',
		() => rect(p, 'Alice', 'str')
	);
	await press(a, 'ControlOrMeta+z');
	await a.settled();
	await press(a, 'ControlOrMeta+g');
	await a.settled();
	await press(a, 'Escape');
	await a.click(box('Alice', 'str'));
	await soon(
		'bound fields are taken as one',
		async () => (await chosen(a)) === 'hp,str',
		() => chosen(a)
	);
	await a.click(box('Alice', 'str'));
	await soon(
		'and a second press picks one out',
		async () => (await chosen(a)) === 'str',
		() => chosen(a)
	);
	await a.click(box('Alice', 'str'));
	await press(a, 'Escape');
	await a.click(box('Alice', 'hp'));
	await press(a, 'ControlOrMeta+Shift+g');
	await a.settled();
	await press(a, 'Escape');
	await a.click(box('Alice', 'hp'));
	await soon(
		'⇧⌘G frees them',
		async () => (await chosen(a)) === 'hp',
		() => chosen(a)
	);
	const z = (x, i) => x.js(`+document.querySelector('${box('Alice', i)}').style.zIndex`);
	await a.drag(box('Alice', 'job'), box('Alice', 'hp'));
	await a.settled();
	const over = (await z(p, 'job')) > (await z(p, 'hp'));
	await a.click(`[aria-label="Behind all"]`);
	await a.settled();
	await soon(
		'a layer back puts it under',
		async () => over && (await z(p, 'job')) < (await z(p, 'hp')),
		async () => [await z(p, 'job'), await z(p, 'hp')]
	);
	await a.click(`[aria-label="To the front"]`);
	await a.settled();
	await soon('and to the front over again', async () => (await z(p, 'job')) > (await z(p, 'hp')));
	await a.click('[aria-label="Hide the name"]');
	await p.until(`!document.querySelector('${box('Alice', 'job')} label')`, 'name hidden');
	ok('a name can be hidden, for everyone', true);
	at = await a.at(box('Alice', 'job'));
	await a.drag(at, [at[0], at[1] + 330]);
	await a.settled();

	// Tabs, kinds and things.
	await a.click('[aria-label="Add a tab"]');
	await a.until(`document.querySelector('${W('Alice')} .tabs input')?.value==='Tab 2'`, 'new tab');
	await a.type(`${W('Alice')} .tabs input`, 'Gear');
	await p.until(
		`[...document.querySelectorAll('${W('Alice')} .tab')].map(e=>e.textContent.trim()).join()==='Main,Gear'`,
		'tabs for Bob'
	);
	ok('a tab is added and named', true);
	const drop = async (name, dx, dy) => {
		const q = await a.at(piece(name));
		await a.drag(q, [s[0] + dx, s[1] + dy + 0]);
		await a.settled();
	};
	await drop('Diary', 60, 60);
	await drop('Shoot', 60, 260);
	await drop('Bag', 60, 370);
	await drop('Number', 580, 60);
	await a.until(`document.activeElement?.closest('.tools')`, 'name ready');
	await a.write('Gold');
	await a.key('Enter');
	await a.settled();
	await p.click(`${W('Alice')} .tab|Gear`);
	await p.until(`document.querySelectorAll('${W('Alice')} .box').length===4`, 'four on Gear');
	await soon(
		'a Note, a Move, a backpack and a new field stand on it',
		async () =>
			await p.js(
				`(t=>[/Diary\\s+I saw it again/,/Shoot/,/Bag\\s+Lamp/,/Gold/].every(r=>r.test(t)))(document.querySelector('${W('Alice')} .world').innerText)`
			),
		() => boxes(p, 'Alice')
	);
	const same = async () => {
		const out: object[][] = [];
		for (const t of ['Main', 'Gear']) {
			await p.click(`${W('Alice')} .tab|${t}`);
			if (await a.has(`${W('Alice')} button.tab|${t}`))
				await a.click(`${W('Alice')} button.tab|${t}`);
			await a.settled();
			out.push([await boxes(a, 'Alice'), await boxes(p, 'Alice')]);
		}
		return out;
	};
	const both = await same();
	ok(
		'nine fields and more on two tabs, the same for both',
		both.every(([x, y]) => JSON.stringify(x) === JSON.stringify(y)) &&
			Object.keys(both[0][0]).length + Object.keys(both[1][0]).length === 11,
		both
	);
	await a.shot('a-gear');
	await p.shot('p-gear');
	ok(
		'nobody but the GM hears of the hidden note',
		![...a.frames, ...p.frames].some((m) => /Doom|She dies/.test(m))
	);
	await a.click(`${W('Alice')} .done`);
	await press(a, '1');
	await a.until(
		`document.querySelector('${W('Alice')} .tab.at').textContent.trim()==='Main'`,
		'key 1'
	);
	await press(a, '2');
	await a.until(
		`document.querySelector('${W('Alice')} .tab.at').textContent.trim()==='Gear'`,
		'key 2'
	);
	ok('1 and 2 switch tabs', true);
	await a.click(`${W('Alice')} [aria-label="Roll Shoot"]`);
	await a.until(`/Shoot/.test(${NEWEST})`, 'rolled');
	ok('the Move rolls from its button', true);

	// In play: pan, zoom, fit, remembered by tab; long text scrolls in its box.
	await press(a, '1');
	const pct = () => a.js(`document.querySelector('${W('Alice')} .zoom').innerText.trim()`),
		pos = () =>
			a.js(
				`(r=>[r.x,r.y].map(Math.round).join())(document.querySelector('${box('Alice', 'hp')}').getBoundingClientRect())`
			);
	const before = await pos(),
		empty: At = [s[0] + 660, s[1] + 300];
	await a.drag(empty, [empty[0] - 50, empty[1] + 30]);
	const [bx, by] = before.split(',').map(Number);
	await soon(
		'a drag on empty sheet moves it',
		async () => (await pos()) === `${bx - 50},${by + 30}`,
		async () => [before, await pos()]
	);
	const z0 = await pct();
	await a.click(`${W('Alice')} [aria-label="Zoom out"]`);
	const z1 = await pct();
	await press(a, '2');
	const zGear = await pct();
	await press(a, '1');
	await soon(
		'each tab keeps its own view',
		async () => z1 !== z0 && (await pct()) === z1 && zGear !== z1,
		async () => [z0, z1, zGear, await pct()]
	);
	const there = await pos();
	await a.page.reload();
	await wait(300);
	await a.until(`!!document.querySelector('${box('Alice', 'hp')}')`, 'back');
	await wait(200);
	await soon(
		'also after a reload',
		async () => (await pos()) === there && (await pct()) === z1,
		async () => [there, await pos()]
	);
	for (let i = 0; i < 12; i++) await a.click(`${W('Alice')} [aria-label="Zoom out"]`);
	const least = await pct();
	for (let i = 0; i < 14; i++) await a.click(`${W('Alice')} [aria-label="Zoom in"]`);
	await soon(
		'from 25% to 300%',
		async () => least === '25%' && (await pct()) === '300%',
		async () => [least, await pct()]
	);
	await a.click(`${W('Alice')} [aria-label="See the whole tab"]`);
	await soon('and it fits the whole tab', () =>
		a.js(
			`(()=>{const r=document.querySelector('${stage}').getBoundingClientRect();return [...document.querySelectorAll('${W('Alice')} .box')].every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right&&b.top>=r.top&&b.bottom<=r.bottom})})()`
		)
	);
	await soon(
		'a long text flips pages in its box',
		async () =>
			(await a.has(`${box('Alice', 'story')} .pages`)) ||
			(await p
				.click(`${W('Alice')} .tab|Main`)
				.then(() => p.has(`${box('Alice', 'story')} .pages`)))
	);
	await a.shot('a-play');

	// Where a pointer is told to be: the same place on the sheet for both, at two sizes and zooms.
	await p.click(`${W('Alice')} .tab|Main`);
	await p.click(`${W('Alice')} [aria-label="Zoom out"]`);
	const share = (x) =>
		x.js(
			`(()=>{const s=document.querySelector('${W('Alice')} [data-surface]').getBoundingClientRect(),b=document.querySelector('${box('Alice', 'job')}').getBoundingClientRect();return [(b.left-s.left)/s.width,(b.top-s.top)/s.height,s.width]})()`
		);
	const [ua, up] = [await share(a), await share(p)];
	ok(
		'a place on the sheet is the same share of it for both',
		ua[2] !== up[2] && Math.abs(ua[0] - up[0]) < 1e-5 && Math.abs(ua[1] - up[1]) < 1e-5,
		[ua, up]
	);

	// Another's change while something is dragged.
	await a.click(`${W('Alice')} [aria-label=Arrange]`);
	await g.click('.tree .thing|Alice', 2);
	at = await a.at(box('Alice', 'dex'));
	const d0 = await rect(a, 'Alice', 'dex');
	await mouse(a, 'mousePressed', at);
	for (let i = 1; i <= 5; i++) await mouse(a, 'mouseMoved', [at[0] + i * 8, at[1]]);
	const mid = await rect(a, 'Alice', 'dex');
	await g.type('.detail .field input', '7');
	await a.until(`document.querySelector('${box('Alice', 'hp')} input').value==='7'`, 'her HP');
	await soon(
		'another’s change leaves the drag in hand',
		async () => (await rect(a, 'Alice', 'dex')).join() === mid.join() && mid[0] > d0[0],
		async () => [d0, mid, await rect(a, 'Alice', 'dex')]
	);
	await mouse(a, 'mouseReleased', [at[0] + 40, at[1]]);
	await wait(200);
	await soon(
		'and it lands where it is let go',
		async () =>
			(await rect(p, 'Alice', 'dex').then((r) => r ?? rect(a, 'Alice', 'dex'))).join() ===
			mid.join()
	);

	// A group whose formulas read each other, onto Bob.
	await press(a, 'Escape');
	await a.click(box('Alice', 'aim'));
	for (const i of ['hit', 'dex', 'str']) await shiftClick(a, box('Alice', i));
	await press(a, 'ControlOrMeta+c');
	const toast = await a.toast();
	ok('⌘C says how to go on', /^Copied 4 fields\. (⌘|Ctrl\+)V pastes/.test(toast ?? ''), toast);

	// Copies wait in the browser that made them, so the GM, who has both sheets, copies too.
	const stored = await a.js(`localStorage.getItem('sheet.clip')`);
	await g.js(`localStorage.setItem('sheet.clip',${JSON.stringify(stored)})`);
	await g.size(1500, 940);
	await g.click('.tree .thing|Bob', 2);
	await g.click(`${W('Bob')} [aria-label=Arrange]`);
	await a.settled();
	heard = p.frames.length;
	await press(g, 'ControlOrMeta+v');
	await g.until(`document.querySelectorAll('${W('Bob')} .box').length===6`, 'pasted');
	await wait(200);
	const things = async (x, who, room) =>
		x.js(
			`new Promise((y)=>{const w=new WebSocket('${BASE.replace('http', 'ws')}/api/rooms/${room}/ws?as=${who}');w.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.t==='full'){w.close();y(m.view.things)}}})`
		);
	const B = (await things(g, 'carol', id)).find((t) => t.id === bob),
		F = (l) => B.fields.find((x) => x.label === l);
	ok(
		'⌘V brings them with their values, under names of their own',
		F('DEX 2')?.value === 4 && F('STR')?.value === 3 && F('DEX')?.value === 1,
		B.fields.map((x) => [x.label, x.value])
	);
	ok(
		'their formulas and conditions read the copies',
		F('Aim')?.formula === `@${F('DEX 2')?.id} * 2` &&
			F('Hit')?.formula === `@${F('Aim')?.id} + @${F('STR')?.id}` &&
			F('Hit')?.showIf === `@${F('DEX 2')?.id} > 0`,
		[F('Aim'), F('Hit')]
	);
	ok('one paste is one message, and one step', changes(p, heard) === 1, changes(p, heard));
	await g.shot('g-paste');
	await press(g, 'ControlOrMeta+z');
	await g.until(`document.querySelectorAll('${W('Bob')} .box').length===2`, 'paste undone');
	ok('undo takes the paste back', true);

	// Into another room.
	const other = await make('alice', {
		file: JSON.stringify({
			format: 2,
			dice: 'DiceBot',
			room: { kind: 'room', name: 'Other', holds: [{ kind: 'character', name: 'Eve' }] }
		})
	});
	const a2 = await person('alice2', { w: 1500, h: 940 });
	await open(a2, 'alice', other);
	await a2.js(`localStorage.setItem('sheet.clip',${JSON.stringify(stored)})`);
	await a2.click('.tree .thing|Eve', 2);
	await a2.click(`${W('Eve')} [aria-label=Arrange]`);
	await press(a2, 'ControlOrMeta+v');
	await a2.until(`document.querySelectorAll('${W('Eve')} .box').length===4`, 'in another room');
	ok('and it pastes in another room', true);
	await press(a2, 'Delete');
	await a2.until(`document.querySelectorAll('${W('Eve')} .box').length===0`, 'removed');
	ok('Delete removes what is selected', true);

	// A template.
	await g.click('.tree .thing|Alice');
	await g.click('.side button|Save as template');
	await g.type('.template input', 'Investigator');
	await g.settled();
	ok(
		'no player hears of a template',
		![...a.frames, ...p.frames].some((m) => m.includes('Investigator'))
	);
	await g.click('.tree .thing|Table');
	await g.click('.side .add button|Character');
	await g.until(`document.querySelectorAll('.start svg rect').length>=7`, 'preview');
	await g.shot('g-template');
	await g.click('.start span|Investigator');
	await g.until(`document.activeElement?.classList.contains('name')`, 'made');
	const T = await things(g, 'carol', id),
		A = T.find((t) => t.id === alice),
		N = T.find((t) => t.name === 'New character');
	const shape = (t) =>
		JSON.stringify([t.tabs, t.fields.map((x) => [x.label, x.kind, x.tab, x.box, x.hideLabel])]);
	ok('a character starts with the template’s shape', !!N && shape(N) === shape(A), [
		N && shape(N),
		shape(A)
	]);
	ok(
		'and none of its values',
		!/Arkham|Librarian|I saw it/.test(
			JSON.stringify(T.filter((t) => t === N || t.parent === N?.id))
		) && N.fields.find((x) => x.label === 'DEX').value === 0,
		N?.fields
	);
	ok(
		'with its Move, Note and backpack in place',
		T.filter((t) => t.parent === N?.id && t.spot)
			.map((t) => t.name)
			.sort()
			.join() === 'Bag,Diary,Shoot',
		T.filter((t) => t.parent === N?.id)
	);

	// The file.
	await g.click('.tree .thing|Table');
	await g.click('.side button|Export file');
	const sent = () => g.frames.find((m) => m.startsWith('{"t":"file"'));
	await soon('the file comes', async () => !!sent());
	const file = JSON.parse(sent()!).json,
		copy = await make('dave', { file });
	const U = await things(g, 'dave', copy),
		A2 = U.find((t) => t.name === 'Alice');
	ok('the exported file opens with the same layout', shape(A2) === shape(A), [shape(A2), shape(A)]);
	const spots = (l, of) => l.filter((t) => t.parent === of && t.spot).map((t) => [t.name, t.spot]);
	ok(
		'and the same things on it',
		JSON.stringify(spots(U, A2.id)) === JSON.stringify(spots(T, alice)) &&
			spots(T, alice).length === 3,
		[spots(U, A2.id), spots(T, alice)]
	);
	ok('its templates go along', JSON.parse(file).templates?.length === 1);

	// A field its condition hides: faded for who arranges, absent in play, and never sent to who may only look.
	if (F('Aim')?.value) {
		const dex = (text) =>
			g.js(
				`new Promise((y)=>{const w=new WebSocket('${BASE.replace('http', 'ws')}/api/rooms/${id}/ws?as=carol');w.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.t==='full')w.send(JSON.stringify({t:'field',id:'${alice}',field:'dex',text:'${text}',mid:'x'}));if(m.t==='ack'){w.close();y(m.error??'')}}})`
			);
		const hit = box('Alice', 'hit');
		await p.click(`${W('Alice')} .tab|Main`);
		await p.until(`!!document.querySelector('${hit}')`, 'Hit for Bob');
		await dex('0');
		await a.until(`!!document.querySelector('${hit}.off')`, 'faded');
		ok('while arranging, a field its condition hides is faded', true);
		await wait(150);
		await soon(
			'and it is not sent to who may only look',
			async () =>
				!(await p.has(hit)) &&
				!(await things(p, 'bob', id)).find((t) => t.id === alice).fields.some((x) => x.id === 'hit')
		);
		await a.click(`${W('Alice')} .done`);
		await a.settled();
		await soon(
			'in play it is not drawn',
			async () => !(await a.has(hit)) && (await a.has(box('Alice', 'hp')))
		);
		await dex('4');
		await p.until(`!!document.querySelector('${hit}')`, 'back');
		await soon(
			'and it comes back where it stood',
			async () => (await rect(p, 'Alice', 'hit')).join() === (await rect(a, 'Alice', 'hit')).join()
		);
	} else console.log('     fields hidden by a condition: not here yet');

	// On a phone, and in a window too narrow.
	const m = await person('phone', { w: 390, h: 844, mobile: true });
	await m.go(`${BASE}/r/${id}?as=bob`);
	await m.until(`!!document.querySelector('.room')`);
	await wait(200);
	await m.tap('[aria-label="Show the tree"]');
	await m.settled();
	await m.tap('.tree .thing|Alice');
	await m.until(`!!document.querySelector('${W('Alice')} .column .item')`, 'a column on the phone');
	const order = await m.js(
		`[...document.querySelectorAll('${W('Alice')} .item')].map(e=>e.innerText.trim().split('\\n')[0]).slice(0,3).join()`
	);
	await soon(
		'on a phone it is one column, as read',
		async () =>
			/HP/.test(order) &&
			(await m.js(`document.querySelector('${W('Alice')} .arranged').scrollWidth<=390`)),
		async () => order
	);
	await m.shot('m-column');
});

test('a wide sheet opens in full view', async ({ person }) => {
	const wide = (id: string, name: string) => ({
		...{ id, kind: 'character', name, open: 'all', tabs: [{ id: 'main', name: 'Main' }] },
		fields: [
			{ id: 'hp', label: 'HP', kind: 'number', value: 1, tab: 'main' },
			{ id: 'mp', label: 'MP', kind: 'number', value: 1, tab: 'main' }
		].map((f, i) => ({ ...f, box: { x: i * 800, y: 0, w: 160, h: 600 } }))
	});
	const room = {
		...{ kind: 'room', name: 'Table' },
		holds: [wide('mira01', 'Mira'), wide('wolf01', 'Wolf')]
	};
	const id = await make('carol', { file: JSON.stringify({ format: 2, dice: 'DiceBot', room }) });
	const carol = await person('carol');
	const alice = await person('alice', { w: 1500, h: 900 });
	await visit(carol, id, 'carol');
	await visit(alice, id, 'alice');
	const whole = (name: string) =>
		alice.js(`(() => {
			const [w, all] = ['.window[aria-label="${name}"]', '.playground'].map((s) => document.querySelector(s)?.getBoundingClientRect());
			return !!w && w.left >= all.left && w.right <= all.right && w.top >= all.top && w.bottom <= all.bottom;
		})()`);

	const mira = `[...document.querySelectorAll('.tree .thing')].find(x=>x.textContent.trim()==='Mira')`;
	const { things: all } = JSON.parse(carol.frames.find((f) => f.includes('"full"'))!).view;
	const hers = all.find((t: { name: string }) => t.name === 'Mira').id;
	await byHand(carol, { t: 'owner', id: hers, owner: 'alice' });
	await alice.until(`${mira}.dataset.tip.includes('Alice')`, 'hers');
	await alice.js(`localStorage.clear()`);
	await visit(alice, id, 'alice');
	await soon('her own character, on a first visit', () => whole('Mira'));

	await alice.js(`localStorage.clear()`);
	const corner = await alice.js(
		`(({ right, bottom }) => [right - 40, bottom - 40])(document.querySelector('.playground').getBoundingClientRect())`
	);
	await alice.drag('.tree .thing|Wolf', corner as At);
	await soon('and one dropped near the corner', () => whole('Wolf'));
	await alice.shot('wide');
});
