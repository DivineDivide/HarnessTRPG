import { BASE, make, ok, soon, test, wait } from '../lib';

test('formulas, and what they must not tell', async ({ person }) => {
	const id = await make('carol', { system: 'mill-creek' });
	const g = await person('gm');
	await g.go(`${BASE}/r/${id}?as=carol`);
	await g.until(`!!document.querySelector('.window')`, 'room', 20000);
	const row = (label) =>
		`[...document.querySelectorAll('.detail .field')].find(f=>f.querySelector('label')?.textContent.trim()===${JSON.stringify(label)})`;
	const value = (p, label) =>
		p.js(
			`(e=>e&&(e.matches('button')?e.textContent.trim():e.value??e.textContent.trim()))((${row(label)})?.querySelector('input,textarea,.value,button.error'))`
		);
	const shows = (p, label, v) =>
		p.until(
			`(e=>e&&(e.matches('button')?e.textContent.trim():e.value??e.textContent.trim()))((${row(label)})?.querySelector('input,textarea,.value,button.error'))===${JSON.stringify(v)}`,
			`${label} = ${v}`
		);
	const text = async (p, t) => p.write(t);
	const letters = async (p, t) => {
		for (const c of t) await text(p, c);
		await wait(60);
	};
	const add = async (p, label, v) => {
		await p.click(`[aria-label="New field's name"]`);
		await text(p, label);
		await p.click(`[aria-label="New field's value"]`);
		await text(p, v);
		await p.key('Enter');
		await p.until(`!!(${row(label)})`, label);
	};
	const settings = async (p, label) => {
		if (!(await p.js(`(${row(label)}).querySelector('.set').ariaExpanded==='true'`)))
			await p.click(`[aria-label="Settings of ${label}"]`);
	};
	const box = (label, part) =>
		`[...(${row(label)}).nextElementSibling.querySelectorAll('.formula')].find(f=>f.querySelector('label').textContent===${JSON.stringify(part)}).querySelector('textarea')`;
	const into = async (p, label, part) => {
		await settings(p, label);
		await p.js(
			`(e=>{e.scrollIntoView({block:'nearest'});e.focus();e.select()})(${box(label, part)})`
		);
	};
	const save = async (p, label, part, v) => {
		await into(p, label, part);
		v ? await text(p, v) : await p.key('Backspace');
		await p.key('Enter');
		await p.settled();
	};
	const hints = (p) =>
		p.js(`[...document.querySelectorAll('.hints button')].map(o=>o.textContent)`);
	const paint = (p) =>
		p.js(
			`[...document.activeElement.previousElementSibling.children].map(s=>[s.textContent,s.className.split(' ')[0],getComputedStyle(s).color])`
		);
	const typed = (p) => p.js('document.activeElement.value');

	// The GM hides the Cultist before Bob has ever come.
	await g.click('.tree .thing|Cultist');
	await g.choose('Seen by', 'GM only').catch(async () => g.choose('Seen by', 'The GM only'));
	await g.type('.detail .wide input', '4815162/2342108');
	await g.click('.tree .thing|Bob');
	const q = await person('bob');
	await q.go(`${BASE}/r/${id}?as=bob`);
	await q.until(`!!document.querySelector('.window')`, 'room', 20000);
	await g.choose('Owner', 'Bob');
	await q.click('.tree .thing|Bob');
	await q.until(
		`!!document.querySelector("[aria-label=\\"New field's name\\"]")`,
		'Bob may change Bob'
	);

	await add(q, 'Might', '3');
	await add(q, 'Defense', '=10+Might');
	await shows(q, 'Defense', '13');
	await shows(g, 'Defense', '13');
	ok('a field typed as =10+Might shows its answer to both', true);
	await g.js(`(${row('Might')}).querySelector('input').focus()`);
	await text(g, '7');
	await g.key('Enter');
	await shows(q, 'Defense', '17');
	ok('Might changed on one page changes Defense on the other', true);

	// The editor: colours, suggestions, keys.
	await into(q, 'Defense', 'Formula');
	await soon(
		'it is written with names',
		async () => (await typed(q)) === '=10+Might',
		() => typed(q)
	);
	await text(q, '=ROUND((HP+Mihgt)*1.5,0)&"x"');
	const p1 = await paint(q),
		of = (t) => p1.find((x) => x[0] === t);
	ok(
		'functions, fields, numbers, words and an unknown name are told apart',
		of('ROUND')?.[1] === 'fn' &&
			of('HP')?.[1] === 'field' &&
			of('1.5')?.[1] === 'num' &&
			of('"x"')?.[1] === 'str' &&
			of('Mihgt')?.[1] === 'unknown' &&
			new Set(['ROUND', 'HP', '1.5', '"x"', 'Mihgt'].map((t) => of(t)[2])).size === 5,
		p1
	);
	await soon('the colours lie under the letters', () =>
		q.js(
			`(()=>{const a=document.activeElement,c=a.previousElementSibling;const d=c.cloneNode(false);d.style.cssText='position:absolute;width:max-content';d.innerHTML=[...c.children].map(s=>s.outerHTML).join('');c.parentNode.append(d);const wide=d.getBoundingClientRect().width;d.textContent=a.value;const plain=d.getBoundingClientRect().width;d.remove();return Math.abs(wide-plain)<0.6&&getComputedStyle(a).font===getComputedStyle(c).font&&a.clientHeight===c.clientHeight&&a.scrollHeight<=a.clientHeight})()`
		)
	);
	ok(
		'a bracket inside another has its own colour',
		new Set(p1.filter((x) => x[0] === '(').map((x) => x[2])).size === 2,
		p1
	);
	await q.js(`document.activeElement.select()`);
	await letters(q, '=10+mi');
	await soon(
		'typing brings suggestions, eight at most',
		async () => (await hints(q))[0] === 'Might' && (await hints(q)).length <= 8,
		() => hints(q)
	);
	const seen = await q.js(
		`(()=>{const l=document.querySelector('.hints').getBoundingClientRect(),d=document.querySelector('.detail').getBoundingClientRect();return l.top<d.bottom&&l.bottom<=d.bottom+1&&l.left>=d.left&&l.right<=d.right})()`
	);
	ok('and they open in sight', seen);
	await q.shot('f-hints');
	await q.key('Tab');
	await soon(
		'Tab takes the first',
		async () => (await typed(q)) === '=10+Might' && !(await hints(q)).length,
		() => typed(q)
	);
	await letters(q, '+f');
	const h = await hints(q);
	await q.key('ArrowDown');
	await q.key('Tab');
	await soon(
		'an arrow goes to the next',
		async () => (await typed(q)) === `=10+Might+${h[1]}`,
		async () => [h, await typed(q)]
	);
	await letters(q, '+f');
	await q.key('Escape');
	await soon(
		'Escape puts them aside',
		async () => !(await hints(q)).length && (await typed(q)).endsWith('+f')
	);
	await q.key('Escape');
	await wait(80);
	await soon(
		'and once more brings back what was there',
		async () => (await q.js(`(${box('Defense', 'Formula')}).value`)) === '=10+Might'
	);
	await save(q, 'Defense', 'Formula', '=10+(');
	const why = await q.js(
		`(${box('Defense', 'Formula')}).closest('.formula').querySelector('p').textContent`
	);
	await soon(
		'what cannot be read is kept and explained, and not sent',
		async () =>
			/can't be read/.test(why) &&
			(await value(q, 'Defense')) === '17' &&
			(await q.js(`(${box('Defense', 'Formula')}).value`)) === '=10+(',
		async () => why
	);
	await save(q, 'Defense', 'Formula', '=10+Might*2');
	await shows(g, 'Defense', '24');
	ok('Enter saves it', true);
	await soon(
		'no browser-made control in the editor',
		async () => (await q.native()).length === 0,
		() => q.native()
	);
	await q.shot('f-editor');

	// Two things of one name.
	await g.click('.tree .thing|Bob');
	await add(g, 'Pack', '=1');
	await into(g, 'Pack', 'Formula');
	await letters(g, '=damage');
	const twins = await hints(g);
	ok(
		'things of one name are told apart by what holds them',
		twins.filter((x) => x.startsWith('[Damage (')).length >= 2 &&
			new Set(twins).size === twins.length,
		twins
	);
	await g.key('Escape');
	await g.key('Escape');

	// What must never leak.
	await add(q, 'Guess', '=Cultist!HP');
	await shows(q, 'Guess', '#REF!');
	ok('Bob’s formula for the hidden Cultist gives #REF!', true);
	await add(q, 'Nobody', '=Ghoul!HP');
	await shows(q, 'Nobody', '#REF!');
	await soon(
		'and so does one for nobody at all',
		async () =>
			(await q.js(`(${row('Nobody')}).querySelector('.error').dataset.tip`)) ===
			(await q.js(`(${row('Guess')}).querySelector('.error').dataset.tip`))
	);
	await add(g, 'Omen', '=Cultist!HP');
	await shows(q, 'Omen', '4815162');
	ok('the GM’s formula on Bob’s sheet gives him its answer', true);
	await settings(q, 'Omen');
	await wait(100);
	await soon(
		'and its text hides the name',
		async () => (await q.js(`(${box('Omen', 'Formula')}).value`)) === '=#REF!',
		() => q.js(`(${box('Omen', 'Formula')}).value`)
	);
	await q.shot('f-omen');
	const cultist = JSON.parse(g.frames.find((f) => f.includes('"t":"full"'))!).view.things.find(
		(t) => t.name === 'Cultist'
	);
	const got = q.frames.join('\n').replaceAll('"formula":"Cultist!HP"', '');
	ok(
		'nothing else of it was ever sent to Bob',
		!/Cultist/.test(got) &&
			!got.includes(cultist.id) &&
			!got.includes(cultist.fields.find((f) => f.label === 'HP').id) &&
			!got.includes('2342108') &&
			got.match(/4815162/g)?.length === 1,
		[got.match(/.{60}Cultist.{30}/g), got.match(/.{40}4815162/g)]
	);

	// Hidden since it was read.
	await g.click('.tree .thing|Rope');
	await add(g, 'Length', '15');
	await q.until(`!!document.querySelector('.tree')`);
	await add(q, 'Reach', '=Rope!Length');
	await shows(q, 'Reach', '15');
	await g.choose('Seen by', 'GM only').catch(async () => g.choose('Seen by', 'The GM only'));
	await shows(q, 'Reach', '#REF!');
	ok('what the GM hides turns Bob’s answer into #REF!', true);
	await q.js(`(${row('Reach')}).scrollIntoView({block:'center'})`);
	const at = await q.js(
		`(r=>[r.x+10,r.y+r.height/2])((${row('Reach')}).querySelector('.error').getBoundingClientRect())`
	);
	await q.hover(at);
	await q.until(
		`/reads something/.test(document.querySelector('.tip:popover-open')?.textContent)`,
		'reason'
	);
	ok('the reason comes on hover', true);
	await q.shot('f-why');

	// Shown if.
	await g.click('.tree .thing|Bob');
	const e = await person('alice');
	await e.go(`${BASE}/r/${id}?as=alice`);
	await e.until(`!!document.querySelector('.window')`, 'room', 20000);
	await e.click('.tree .thing|Bob');
	await e.until(`!!(${row('Might')})`);
	await save(q, 'Might', 'Shown if', '=HP<1');
	await e.until(`!(${row('Might')})`, 'Alice loses Might');
	ok('a field whose condition fails is gone from Alice’s page', true);
	await q.until(`(${row('Might')}).classList.contains('off')`);
	await soon(
		'and stands muted in Bob’s detail',
		async () => Number(await q.js(`getComputedStyle(${row('Might')}).opacity`)) < 0.7
	);
	await q.shot('f-off');
	await q.click('.tree .thing|Bob', 2);
	await q.settled();
	await soon(
		'but not on his sheet',
		async () =>
			!(await q.js(
				`[...document.querySelectorAll('.window[aria-label=Bob] .field label')].some(l=>l.textContent.trim()==='Might')`
			))
	);
	await save(q, 'Might', 'Shown if', '=Mihgt>1');
	await q.until(
		`/name that nothing here has/.test((${box('Might', 'Shown if')}).closest('.formula').querySelector('p').textContent)`,
		'broken condition says so'
	);
	ok('a broken condition says so', !(await e.js(`!!(${row('Might')})`)));
	await save(q, 'Might', 'Shown if', '');
	await e.until(`!!(${row('Might')})`, 'Might is back');
	ok('without a condition it is back', true);

	// By touch, on a phone.
	const m = await person('phone', { w: 390, h: 844, mobile: true });
	await m.go(`${BASE}/r/${id}?as=bob`);
	await m.until(`!!document.querySelector('.window,.tree')`, 'room', 20000);
	if (!(await m.js(`!!document.querySelector('.side:not(.shut) .detail')`))) {
		await m.js(
			`[...document.querySelectorAll('button')].find(x=>/detail/i.test(x.ariaLabel??x.textContent))?.click()`
		);
		await wait(300);
	}
	if ((await m.detail()) !== 'Bob') {
		await m.js(
			`[...document.querySelectorAll('.tree .thing')].find(x=>x.textContent.trim()==='Bob')?.click()`
		);
		await wait(200);
		await m.js(
			`!document.querySelector('.side:not(.shut)')&&[...document.querySelectorAll('button')].find(x=>/detail/i.test(x.ariaLabel??x.textContent))?.click()`
		);
		await wait(300);
	}
	await m.tap('[aria-label="Settings of Defense"]');
	await m.settled();
	await m.js(`(${box('Defense', 'Formula')}).scrollIntoView({block:'center'})`);
	await m.tap('.settings textarea');
	await m.js(`document.activeElement.select()`);
	await letters(m, '=20+mi');
	await m.shot('f-phone');
	await m.tap('.hints button|Might');
	await soon(
		'a finger takes a suggestion, and typing goes on',
		async () => (await typed(m)) === '=20+Might',
		() => typed(m)
	);
	await soon('nothing is wider than the phone', () =>
		m.js(`document.documentElement.scrollWidth<=390`)
	);
	await m.key('Enter');
	await shows(g, 'Defense', '27');
	ok('and it is saved', true);
	await m.tap('.detail button.error');
	await soon('a finger gets the reason on a press', () =>
		m.until(
			`[...document.querySelectorAll('.detail .field p')].some(x=>/reads something/.test(x.textContent))`
		)
	);
});
