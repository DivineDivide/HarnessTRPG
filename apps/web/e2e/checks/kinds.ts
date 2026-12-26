import type { ElementHandle } from '@playwright/test';
import { BASE, make, ok, soon, test, wait, type Person } from '../lib';

test('kinds of fields', async ({ person }) => {
	const J = JSON.stringify;
	const file = {
		format: 1,
		dice: 'DiceBot',
		room: {
			kind: 'room',
			name: 'Kinds',
			holds: [
				{ kind: 'character', name: 'Ada', fields: { HP: [7, 12] } },
				{ kind: 'note', name: 'Page', fields: { Text: 'Old words' } },
				{ kind: 'note', name: 'Vault', seen: 'gm', fields: { Picture: '' } },
				{ kind: 'move', name: 'Hit', fields: { Dice: '2d6*3+1d4*2' } }
			]
		}
	};
	const id = await make('carol', { file: J(file) });
	const p = await person('gm', { h: 1100 }),
		q = await person('bob', { h: 1100, dark: true });

	// The room's own socket of the first page can be cut, the dev server's can't.
	await p.page.addInitScript(
		`{const W=WebSocket;window.wires=[];window.WebSocket=class extends W{constructor(u,...a){const own=String(u).includes('/api/');super(own&&window.away?'ws://localhost:1/':u,...a);if(own)wires.push(this)}}}`
	);
	for (const [x, as] of [
		[p, 'carol'],
		[q, 'bob']
	] as [Person, string][]) {
		await x.go(`${BASE}/r/${id}?as=${as}`);
		await x.until(`!!document.querySelector('.tree .thing')`);
		await x.click('.tree .thing|Ada');
		await x.js(`document.querySelector('.detail').style.flex='1 0 85%'`);
	}

	// What Bob is sent and shown of a field: its row in his detail.
	const row = (name) =>
		`[...document.querySelectorAll('.detail .field')].find(f=>f.querySelector('label').textContent.trim()===${J(name)})`;
	const says = (name) => q.js(`${row(name)}?.textContent.replace(/\\s+/g,' ').trim()`);
	const sees = async (what, name, want) => {
		try {
			await q.until(`(()=>{const e=${row(name)};return !!e&&(${want})(e)})()`, what);
			ok(what, true);
		} catch {
			ok(what, false, await says(name));
		}
	};

	// Without the words of whoever is in the field just now.
	const text = (s) =>
		`(e)=>[...e.children].filter(x=>!x.matches('.typing')).map(x=>x.textContent).join(' ').replace(/\\s+/g,' ').trim()===${J(s)}`;
	const inRow = (name, css, fx = 0.5) => p.place(`${row(name)}?.querySelector(${J(css)})`, fx);
	const undo = async () => {
		await p.click('[aria-label="Take back your last change"]');
		await wait(80);
	};
	const insert = p.write;
	const blur = async () => {
		await p.js(`document.activeElement.blur()`);
		await wait(60);
	};
	const setting = (name) =>
		p
			.js(
				`(()=>{const b=${row(name)}.querySelector('.set');if(b.ariaExpanded!=='true')b.click()})()`
			)
			.then(() => wait(60));
	const shut = (name) =>
		p
			.js(
				`(()=>{const b=${row(name)}.querySelector('.set');if(b.ariaExpanded==='true')b.click()})()`
			)
			.then(() => wait(60));
	const add = async (name, value, kind?) => {
		await p.click(`[aria-label="New field's name"]`);
		await insert(name);
		await p.click(`[aria-label="New field's value"]`);
		await insert(value);
		if (kind) {
			await p.click('.detail form .select');
			await p.click(`.list:popover-open [role=option]|${kind}`);
		}
		await p.click('.detail form .btn');
		await p.until(`!!${row(name)}`, `${name} added`);
	};
	const turn = async (name, kind) => {
		await setting(name);
		await p.choose('Kind', kind);
		await wait(80);
	};

	// A number with a most.
	await soon('− and + stand on one line', () =>
		p.js(
			`(()=>{const [a,b]=[...${row('HP')}.querySelectorAll('.stepper button')].map(x=>x.getBoundingClientRect().y);return a===b})()`
		)
	);
	await p.settled();
	const frames = q.frames.length;
	await p.drag(
		await inRow('HP', '[role=slider]', 0.1),
		await inRow('HP', '[role=slider]', 0.75),
		async () =>
			await soon(
				'a bar dragged shows its number at once',
				async () => (await p.js(`${row('HP')}.querySelector('input').value`)) === '9',
				() => p.js(`${row('HP')}.querySelector('input').value`)
			)
	);
	await sees('and Bob sees where it was let go', 'HP', text('HP 9 of 12'));
	ok(
		'told once, not all the way along',
		q.frames.slice(frames).filter((f) => f.includes('"cur"')).length === 1,
		q.frames.slice(frames)
	);
	await p.js(`${row('HP')}.querySelector('[role=slider]').focus()`);
	await p.key('ArrowRight');
	await p.key('ArrowRight');
	await sees('arrow keys move it', 'HP', text('HP 11 of 12'));
	await undo();
	await sees('undo takes the keys back', 'HP', text('HP 9 of 12'));
	await undo();
	await sees('and then the drag', 'HP', text('HP 7 of 12'));
	await setting('HP');
	await p.choose('Bar', 'Not shown');
	await sees('its bar can be hidden', 'HP', `(e)=>!e.querySelector('.bar')`);
	await undo();
	await sees('and undone', 'HP', `(e)=>!!e.querySelector('.bar')`);
	await shut('HP');

	// A number.
	await add('Might', '50');
	await sees('50 is a number', 'Might', text('Might 50'));
	await p.click(await inRow('Might', '.stepper button:last-child'));
	await p.click(await inRow('Might', '.stepper button:last-child'));
	await sees('any number has a +', 'Might', text('Might 52'));
	await undo();
	await sees('undone', 'Might', text('Might 50'));
	for (const [kind, blank] of [
		['Boxes to tick', `(e)=>e.querySelectorAll('i').length===4&&!e.querySelector('i.on')`],
		['Tags', text('Might')],
		['Text', text('Might')],
		['Picture', text('Might')],
		['Choice from a list', text('Might —')],
		['Number with a most', text('Might 10 of 10')]
	]) {
		await turn('Might', kind);
		await sees(`as ${kind} it reads blank`, 'Might', blank);
	}
	ok(
		'and Bob is not sent what it held',
		!/"value":50/.test(q.frames.slice(-3).join()),
		q.frames.slice(-3)
	);
	await turn('Might', 'Number');
	await sees('back as a number it is 50 again', 'Might', text('Might 50'));
	await undo();
	await sees('undo changes the kind back', 'Might', text('Might 10 of 10'));
	await turn('Might', 'Number');
	await p.type('.detail .settings input', '**Power**');
	await sees('renamed, its name wears Markdown', 'Power', `(e)=>!!e.querySelector('label strong')`);
	await undo();
	await sees('undone', 'Might', text('Might 50'));
	await shut('Might');

	// Boxes.
	await add('Luck', '1/3', 'Boxes to tick');
	await sees(
		'1/3 is three boxes, one ticked',
		'Luck',
		`(e)=>[...e.querySelectorAll('i')].map(i=>+i.classList.contains('on')).join('')==='100'`
	);
	await p.click(await inRow('Luck', '[role=checkbox]:nth-child(3)'));
	await sees(
		'the third ticks alone',
		'Luck',
		`(e)=>[...e.querySelectorAll('i')].map(i=>+i.classList.contains('on')).join('')==='101'`
	);
	await p.click('[aria-label="Boxes of Luck, one more"]');
	await sees(
		'a box is added',
		'Luck',
		`(e)=>[...e.querySelectorAll('i')].map(i=>+i.classList.contains('on')).join('')==='1010'`
	);
	await undo();
	await sees('and undone', 'Luck', `(e)=>e.querySelectorAll('i').length===3`);
	await undo();
	await sees('and the tick', 'Luck', `(e)=>e.querySelectorAll('i.on').length===1`);
	await shut('Luck');
	const ticks = () => p.js(`${row('Luck')}.querySelectorAll('i.on').length`);
	await p.js(`window.away=true;wires.forEach(w=>w.close())`);
	await p.until(
		`/^Offline/.test(document.querySelector('.toast')?.textContent.trim()??'')`,
		'offline'
	);
	await p.click(await inRow('Luck', '[role=checkbox]:nth-child(2)'));
	await p.click(await inRow('Luck', '[role=checkbox]:nth-child(3)'));
	await soon(
		'with the room away a tick shows, and the one before it stays',
		async () => (await ticks()) === 3,
		() => ticks()
	);
	await p.js(`window.away=false`);
	await sees('and both land once it is back', 'Luck', `(e)=>e.querySelectorAll('i.on').length===3`);
	await wait(150);
	await soon(
		'and still stand here',
		async () => (await ticks()) === 3,
		() => ticks()
	);

	// A choice.
	await add('Aim', '', 'Choice from a list');
	await p.click('.settings textarea');
	await insert('North\nSouth\nNorth');
	await blur();
	await wait(80);
	await p.click(await inRow('Aim', '.select'));
	await p.click('[role=option]|South');
	await sees('Bob sees what is chosen', 'Aim', text('Aim South'));
	await p.click('.settings textarea');
	await p.js(`document.activeElement.select()`);
	await insert('East');
	await blur();
	await wait(80);
	await soon(
		'a value off the list still shows',
		async () =>
			(await p.js(`${row('Aim')}.querySelector('.select').textContent.trim()`)) === 'South'
	);
	await sees('for Bob too', 'Aim', text('Aim South'));
	await undo();
	await undo();
	await sees('undone', 'Aim', text('Aim —'));
	await shut('Aim');

	// Tags.
	await add('Mood', 'brave', 'Tags');
	await p.click(await inRow('Mood', 'input'));
	await insert('tired， calm、sad, brave');
	await p.key('Enter');
	await sees(
		'commas of every kind part tags',
		'Mood',
		`(e)=>[...e.querySelectorAll('.tag')].map(x=>x.textContent.trim()).join('|')==='brave|tired|calm|sad'`
	);
	await p.click('[aria-label="Remove tired"]');
	await sees('one is removed', 'Mood', `(e)=>e.querySelectorAll('.tag').length===3`);
	await undo();
	await sees('and undone', 'Mood', `(e)=>e.querySelectorAll('.tag').length===4`);

	// Text, and what someone may try with it.
	const evil = `**bold** {fire|frost}\n<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>\n[x](javascript:window.pwned=1) ![y](http://192.168.0.1/z.png) {a" onfocus|<b>|<script>=<img src=x onerror=window.pwned=1>}`;
	await add('Notes', 'x', 'Text');
	await p.click(await inRow('Notes', '.write'));
	await p.until(`document.activeElement.tagName==='TEXTAREA'`, 'pressed, it is written');
	await p.js(`document.activeElement.select()`);
	await insert(evil);
	await blur();
	await sees('Markdown shows', 'Notes', `(e)=>e.querySelector('strong')?.textContent==='bold'`);
	await soon(
		'both lists in it are lists',
		async () => (await p.js(`${row('Notes')}.querySelectorAll('.pick .select').length`)) === 2
	);
	const hostile = `[...document.querySelectorAll('.md *')].filter(e=>/^(SCRIPT|IMG|B|IFRAME)$/.test(e.tagName)||/^javascript/.test(e.getAttribute('href')??'')||[...e.attributes].some(a=>/^on/.test(a.name))).map(e=>e.outerHTML)`;
	for (const x of [p, q])
		ok(
			`nothing typed becomes markup or script for ${x.name}`,
			(await x.js(hostile)).length === 0 && !(await x.js('window.pwned')),
			await x.js(hostile)
		);
	await p.click(await inRow('Notes', '.pick .select'));
	await p.click('[role=option]|frost');
	await sees(
		'a choice in the text is kept in it',
		'Notes',
		`(e)=>/bold frost/.test(e.textContent.replace(/\\s+/g,' '))`
	);
	await soon(
		'and shown there, still under the keys',
		async () =>
			(await p.js(
				`${row('Notes')}.querySelector('.pick .select')===document.activeElement&&document.activeElement.textContent.trim()`
			)) === 'frost',
		() => p.js(`document.activeElement.outerHTML.slice(0,90)`)
	);
	await undo();
	await sees('undone', 'Notes', `(e)=>/bold fire \\/ frost/.test(e.textContent)`);
	await p.js(`${row('Notes')}.querySelector('.write').focus()`);
	await p.key('Enter');
	await insert(' by keys');
	await p.key('Escape');
	await sees(
		'text is written by keyboard alone',
		'Notes',
		`(e)=>/by keys/.test(e.textContent)&&!!e.querySelector('strong')`
	);
	await soon(
		'no browser-made control',
		async () => (await p.native()).length === 0,
		() => p.native()
	);
	await p.shot('k-gm');
	await q.shot('k-bob');

	// Pictures.
	const give = (name, how, make) =>
		p.js(
			`(async()=>{const d=new DataTransfer();d.items.add(await (${make})());const e=${row(name)}.querySelector('[role=group]');e.dispatchEvent(${how === 'paste' ? `new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d})` : `new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d})`})})()`
		);
	const png = (w, h, c) =>
		`async()=>{const c=new OffscreenCanvas(${w},${h}),x=c.getContext('2d');x.fillStyle=${J(c)};x.fillRect(0,0,${w},${h});return new File([await c.convertToBlob()],'a.png',{type:'image/png'})}`;
	await add('Badge', '', 'Picture');
	await give('Badge', 'paste', png(2000, 1000, 'red'));
	await sees(
		'a pasted picture shows for Bob',
		'Badge',
		`(e)=>e.querySelector('img')?.naturalWidth===1024`
	);
	const src = await q.js(`${row('Badge')}.querySelector('img').getAttribute('src')`);
	ok('kept here as WebP', /^\/api\/pictures\/[0-9a-f]{64}\.webp$/.test(src), src);
	await undo();
	await sees('undone', 'Badge', `(e)=>!e.querySelector('img')`);
	await give(
		'Badge',
		'drop',
		`async()=>new File(['<svg viewBox="0 0 9 9"><script>1</script><circle r="4"/></svg>'],'a.svg',{type:'image/svg+xml'})`
	);
	await sees(
		'a dropped SVG is kept as drawn',
		'Badge',
		`(e)=>/\\.svg$/.test(e.querySelector('img')?.getAttribute('src')??'')`
	);
	await give('Badge', 'drop', `async()=>new File(['%PDF-1.7'],'a.pdf',{type:'application/pdf'})`);
	await p.until(`!!document.querySelector('[role=alert]')`, 'told');
	await soon(
		'a PDF is no picture',
		async () => (await p.toast()) === 'That is not a picture.',
		() => p.toast()
	);
	await sees(
		'and changes nothing',
		'Badge',
		`(e)=>/\\.svg$/.test(e.querySelector('img')?.getAttribute('src')??'')`
	);
	await p.click(await inRow('Badge', '[aria-label^="Take away"]'));
	await sees('a picture is taken away', 'Badge', `(e)=>!e.querySelector('img')`);
	await p.click(await inRow('Badge', 'input'));
	await insert('/maps/mill.svg');
	await p.key('Enter');
	await sees(
		'an address is typed',
		'Badge',
		`(e)=>e.querySelector('img')?.getAttribute('src')==='/maps/mill.svg'&&e.querySelector('img').naturalWidth>0`
	);
	const picked = await p.page.evaluateHandle(`${row('Badge')}.querySelector('input[type=file]')`);
	await (picked.asElement() as unknown as ElementHandle).setInputFiles({
		name: 'pick.svg',
		mimeType: 'image/svg+xml',
		buffer: Buffer.from('<svg viewBox="0 0 8 8"><rect width="8" height="8"/></svg>')
	});
	await sees(
		'a file is picked',
		'Badge',
		`(e)=>/^\\/api\\/pictures\\/.*svg$/.test(e.querySelector('img')?.getAttribute('src')??'')`
	);

	// Each kind to another and back holds what it held.
	const holds = (name) =>
		q.js(
			`(()=>{const e=${row(name)}.cloneNode(true);e.querySelector('.typing')?.remove();return [e.textContent.replace(/\\s+/g,' ').trim(),[...e.querySelectorAll('i')].map(i=>+i.classList.contains('on')).join(''),e.querySelector('img')?.getAttribute('src')].join('~')})()`
		);
	for (const [name, kind, other] of [
		['HP', 'Number with a most', 'Tags'],
		['Luck', 'Boxes to tick', 'Text'],
		['Aim', 'Choice from a list', 'Number'],
		['Mood', 'Tags', 'Boxes to tick'],
		['Notes', 'Text', 'Number'],
		['Badge', 'Picture', 'Tags']
	]) {
		const was = await holds(name);
		await turn(name, other);
		for (let i = 0; i < 50 && (await holds(name)) === was; i++) await wait(20);
		const between = await holds(name);
		await turn(name, kind);
		for (let i = 0; i < 50 && (await holds(name)) !== was; i++) await wait(20);
		await soon(
			`${kind} → ${other} → back`,
			async () => between !== was && (await holds(name)) === was,
			async () => [was, between, await holds(name)]
		);
		await shut(name);
	}

	// On what is hidden from Bob, not a word of it.
	await p.click('.tree .thing|Vault');
	await p.until(`${row('Picture')}!==undefined`, 'the Vault');
	await p.settled();
	await q.quiet();
	const heard = q.frames.length;
	await give('Picture', 'paste', png(30, 30, 'blue'));
	await p.until(`!!${row('Picture')}.querySelector('img')`, 'hidden picture');
	const secret = await p.js(`${row('Picture')}.querySelector('img').getAttribute('src')`);
	await wait(200);
	ok(
		'a picture on something hidden never reaches Bob',
		secret.length > 60 &&
			!q.frames.some((f) => f.includes(secret) || f.includes('Vault')) &&
			q.frames.length === heard,
		[secret, q.frames.slice(heard)]
	);

	// A note's own page, and dice left alone.
	await p.click('.tree .thing|Page', 2);
	await p.click('.window[aria-label=Page] .write');
	await p.js(`document.activeElement.select()`);
	await insert('- New *words*');
	await blur();
	await q.click('.tree .thing|Page', 2);
	await q.until(
		`document.querySelector('.window[aria-label=Page] li em')?.textContent==='words'`,
		'the note'
	);
	ok('a note’s page shows its Markdown', true);
	await p.click('.tree .thing|Hit');
	await soon(
		'dice text is shown as typed',
		async () =>
			(await p.js(`document.querySelector('.detail .field input').value`)) === '2d6*3+1d4*2'
	);

	// A phone.
	const m = await person('phone', { w: 390, h: 844, mobile: true });
	await m.go(`${BASE}/r/${id}?as=carol`);
	await m.until(`!!document.querySelector('.playground')`);
	if (!(await m.has('.tree .thing|Ada'))) await m.tap('[aria-label="Show the tree"]');
	await m.tap('.tree .thing|Ada');
	await m.until(`!!document.querySelector('.window[aria-label=Ada] [role=slider]')`, 'its window');
	await wait(200);
	await soon('nothing is wider than a phone', () =>
		m.js(
			`[...document.querySelectorAll('.window[aria-label=Ada] .field')].every(e=>e.scrollWidth<=e.clientWidth+1)`
		)
	);
	const bar = '.window[aria-label=Ada] [role=slider]';
	await q.click('.tree .thing|Ada');
	await m.touch(await m.at(bar, 0.1), await m.at(bar, 0.5));
	await sees('a finger drags the bar', 'HP', text('HP 6 of 12'));
	await m.shot('k-phone');
});
