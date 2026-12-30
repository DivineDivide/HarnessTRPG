import { BASE, BOX, CHAT, make, ok, soon, test, wait, type Person, MILL } from '../lib';

const J = JSON.stringify;
const box = (x: number, y: number, w = 160, h = 56) => ({ tab: 'main', box: { x, y, w, h } });
const number = (id: string, label: string, value: number, more: object = {}) => ({
	...{ id, label, kind: 'number', value },
	...more
});
const NAME = { id: 'name', name: '名稱', kind: 'text' };
const TEXT = { id: 'text1', label: '內文', kind: 'text' };

/** A room whose own words are all Chinese, so that any English on its screens is the site's. */
const file = {
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ kind: 'room', name: '霧港' },
		holds: [
			{
				...{ id: 'inn001', kind: 'scene', name: '酒館', seen: 'all', open: 'all', w: 12, h: 9 },
				holds: [
					{
						...{
							id: 'ada001',
							kind: 'character',
							name: '艾妲',
							cell: [2, 2],
							seen: 'all',
							open: 'all'
						},
						tabs: [
							{ id: 'main', name: '主要' },
							{ id: 'more', name: '其他' }
						],
						fields: [
							{ ...number('hp', '生命', 9, box(0, 0)), max: 12 },
							number('luck', '幸運', 50, {
								...box(176, 0),
								rules: [{ id: 'sip', when: { press: 'drink1!' }, then: ['{GM}@luck -= 1/0'] }]
							}),
							{
								...{ id: 'arm', label: '武器', kind: 'choice', value: '劍' },
								choices: ['劍', '弓'],
								...box(352, 0)
							},
							{
								...{ id: 'half', label: '一半', kind: 'formula' },
								formula: '{GM}@hp/2',
								...box(0, 72)
							},
							{
								...{ id: 'seen1', label: '標籤', kind: 'tags', value: ['怕火', '夜視'] },
								...box(176, 72)
							},
							{
								...{ id: 'face', label: '畫像', kind: 'image', value: '' },
								...box(352, 72, 160, 120)
							},
							{
								...{ id: 'bag', label: '行李', kind: 'table', ...box(0, 208, 512, 160) },
								columns: [NAME, { id: 'much', name: '數量', kind: 'number' }],
								value: [
									{ id: 'r1', cells: { name: '繩索', much: 1 } },
									{ id: 'r2', cells: { name: '火把', much: 3 } }
								]
							},
							{ ...TEXT, value: '這是 **粗體** 和 *斜體*。', ...box(0, 384, 512, 80) }
						],
						holds: [
							{
								...{ id: 'drink1', kind: 'move', name: '喝藥水' },
								fields: [{ ...TEXT, value: '一口喝完。' }]
							},
							{
								...{ id: 'pack01', kind: 'backpack', name: '背包一' },
								holds: [{ kind: 'item', name: '鑰匙' }]
							}
						]
					}
				]
			},
			{ kind: 'note', name: '傳聞', fields: [{ ...TEXT, value: '有人在碼頭失蹤。' }] }
		]
	}
};

/** The fields the site gives by itself, or finds by name: the data has them in English. */
const hit = (then: string) => ({ rules: [{ id: 'ow', when: { press: 'hit001!' }, then: [then] }] });
const PICTURE = { id: 'face', label: 'Picture', kind: 'image', value: '' };
const given = {
	format: 2,
	dice: 'DiceBot',
	room: {
		...{ kind: 'room', name: '霧港' },
		holds: [
			{
				...{ id: 'pier01', kind: 'scene', name: '碼頭', seen: 'all', open: 'all' },
				fields: [number('across', 'Columns', 12), number('down', 'Rows', 8), PICTURE],
				holds: [
					{
						...{ id: 'ben001', kind: 'character', name: '小班', seen: 'all', open: 'all' },
						fields: [
							{
								...number('hp', 'HP', 10),
								kind: 'resource',
								value: { cur: 10, max: 10 },
								...hit('{GM}@hp -= 1')
							},
							{ id: 'about', label: 'Notes', kind: 'text', value: '' },
							PICTURE,
							{
								...{ id: 'states', label: 'Statuses', kind: 'table' },
								columns: [
									NAME,
									{ id: 'left', name: '回合', kind: 'number', ...hit('{GM}@left -= 1') }
								],
								value: [{ id: 'r1', cells: { name: '中毒', left: 3 } }]
							},
							number('size', 'Size', 1),
							number('luck', 'Luck', 50),
							{ id: 'half', label: '一半', kind: 'formula', formula: '{GM}@hp/2' }
						],
						holds: [
							{
								...{ id: 'hit001', kind: 'move', name: '挨打' },
								fields: [
									{ id: 'dice', label: 'Dice', kind: 'text', value: '1d1' },
									{ id: 'came', label: 'Result', kind: 'text', value: '痛' }
								]
							}
						]
					},
					{
						...{ id: 'sign01', kind: 'note', name: '告示', seen: 'all', open: 'all' },
						fields: [{ id: 'words', label: 'Text', kind: 'text', value: '閒人勿進' }, PICTURE]
					}
				]
			}
		]
	}
};
const thing = (name: string) => `.tree .thing|${name}`;
const field = (label: string) =>
	`[...document.querySelectorAll('.detail .field')].find(f=>f.querySelector('label')?.textContent.trim()===${J(label)})`;
const enter = async (p: Person, id: string, as: string) => {
	await p.go(`${BASE}/r/${id}?as=${as}`);
	await p.until(`!!document.querySelector('.tree .thing')`);
};
/** Types over what an input holds, and enters it. */
const wrong = async (p: Person, input: string, text: string) => {
	await p.click(await p.place(input));
	await p.key('ControlOrMeta+a');
	await p.write(text);
	await p.key('Enter');
};
const latest = async (p: Person) => (await p.log())[0];
/** Whether it ever asks for the translations. */
const loads = (p: Person) => {
	const asked = { zh: false };
	p.page.on('request', (r) => (asked.zh ||= /\/src\/zh\//.test(r.url())));
	return asked;
};

test('one room, read in two languages', async ({ person }) => {
	const id = await make('carol', { file: J(file) });
	const alice = await person('alice', { h: 1000 });
	const bob = await person('bob', { h: 1000, locale: 'zh-TW' });
	const gm = await person('gm', { h: 1000 });
	const [english, chinese] = [loads(alice), loads(bob)];
	await enter(gm, id, 'carol');
	await enter(alice, id, 'alice');
	await enter(bob, id, 'bob');

	ok(
		'until somebody picks, the page follows the browser',
		`${await alice.js('document.documentElement.lang')} ${await bob.js('document.documentElement.lang')}` ===
			'en zh-Hant-TW'
	);
	ok('and only who reads Chinese loads it', !english.zh && chinese.zh);
	await soon('who joins is told in English', async () =>
		(await alice.log()).includes('Bob: joins the table')
	);
	await soon('and in Chinese', async () => (await bob.log()).includes('Bob：加入了這一桌'));

	await gm.click(thing('艾妲'));
	await gm.choose('Owner', 'Alice');
	await gm.settled();
	await alice.click(thing('艾妲'));
	await bob.click(thing('艾妲'));
	await alice.until(`!!${field('幸運')}?.querySelector('input:not([readonly])')`);

	// A number, and a rename: the same line, each word of it in the reader's language.
	await alice.click(await alice.place(`${field('幸運')}.querySelector('input')`));
	await alice.key('ControlOrMeta+a');
	await alice.write('-3');
	await alice.key('Enter');
	await soon('Alice reads her change', async () => /50 → 47/.test(await latest(alice)));
	await soon('and Bob reads it', async () => /50 → 47/.test(await latest(bob)));
	await alice.type('.side input.name', '艾達');
	await soon(
		'a new name in English',
		async () => (await latest(alice)) === 'Alice: 艾妲 is now 艾達',
		() => latest(alice)
	);
	await soon(
		'and in Chinese',
		async () => (await latest(bob)) === 'Alice：艾妲 改名為 艾達',
		() => latest(bob)
	);

	// A rule that fails: the room says that it did, and the engine why.
	await alice.js(`document.querySelector('[aria-label="Use 喝藥水"]').click()`);
	await soon(
		'why a rule failed, in English',
		async () => /the rule on 幸運 failed\. It divides by zero\./.test(await latest(alice)),
		() => latest(alice)
	);
	await soon(
		'and in Chinese',
		async () => /幸運 的規則失敗了。除以零。/.test(await latest(bob)),
		() => latest(bob)
	);

	// What the room refuses.
	const luck = (p: Person, text: string) =>
		wrong(p, `${field('幸運')}.querySelector('input')`, text);
	await luck(alice, 'abc');
	await soon(
		'Alice is refused in English',
		async () => (await alice.toast()) === '幸運 is a number: type 7, -7 or 7/10.',
		() => alice.toast()
	);
	await gm.click(thing('艾達'));
	await gm.choose('Owner', 'Bob');
	await gm.settled();
	await bob.until(`!!${field('幸運')}?.querySelector('input:not([readonly])')`);
	await luck(bob, 'abc');
	await soon(
		'and Bob in Chinese',
		async () => (await bob.toast()) === '幸運 是數字：請輸入 7、-7 或 7/10。',
		() => bob.toast()
	);
	await bob.shot('refused');

	// A formula that can't be read, which only the engine can say why.
	await bob.click('.detail .set|一半');
	const formula = `document.getElementById([...document.querySelectorAll('.detail label')].find(x=>x.textContent.trim()==='公式')?.htmlFor)`;
	const why = `document.querySelector('.detail .formula .error').textContent`;
	await wrong(bob, formula, '=1+');
	await soon(
		'why a formula cannot be read, in Chinese',
		async () =>
			/無法讀懂：公式還沒寫完。/.test(await bob.js(`document.querySelector('.detail').innerText`)),
		() => bob.js(`document.querySelector('.detail .error, .detail .formula p')?.textContent`)
	);
	await wrong(bob, formula, '=沒這個');
	await soon(
		'and what it comes to',
		async () => (await bob.js(why)) === '#NAME? 它用了這裡沒有的名稱。',
		() => bob.js(why)
	);

	const before = { alice: await alice.log(), bob: await bob.log() };
	await alice.page.reload();
	await bob.page.reload();
	await alice.until(`document.querySelectorAll('[role=log] [role=group]').length>2`);
	await bob.until(`document.querySelectorAll('[role=log] [role=group]').length>2`);
	const same = (a: string[], b: string[]) => a.some((l) => b.includes(l) && /→/.test(l));
	ok(
		'after a reload each still reads it so',
		same(await alice.log(), before.alice) && same(await bob.log(), before.bob)
	);

	// Changing the language keeps what is open and what is half written.
	await bob.page.mouse.dblclick(...(await bob.at(thing('艾達'))));
	await bob.until(`!!document.querySelector('.window[aria-label="艾達"]')`);
	const dice = `document.querySelector('${BOX}')`;
	await bob.click(CHAT);
	await bob.click(BOX);
	await bob.write('2d6+');
	await bob.js(`window.stays=${dice}`);
	await bob.click('.side .tabs button:first-child');
	await bob.click(thing('霧港'));
	await bob.choose('語言', 'English');
	await soon('the page turns to English at once', () =>
		bob.js(`document.documentElement.lang==='en'&&/Copy invite link/.test(document.body.innerText)`)
	);
	ok(
		'with the roll that was half typed, and the sheet that was open',
		await bob.js(
			`window.stays.isConnected&&window.stays.value==='2d6+'&&!!document.querySelector('.window[aria-label="艾達"]')`
		)
	);
	await soon('the log too is English now', async () =>
		/艾妲 is now 艾達/.test((await bob.log()).join())
	);
	await bob.page.reload();
	await bob.until(`!!document.querySelector('.tree .thing')`);
	ok('this browser remembers it', (await bob.js('document.documentElement.lang')) === 'en');
});

test('a field that the site names is called by a word of the reader’s language', async ({
	person
}) => {
	const id = await make('carol', { file: J(given) });
	const alice = await person('alice', { h: 1000 });
	const gm = await person('carol', { h: 1000, locale: 'zh-TW' });
	await enter(alice, id, 'alice');
	await enter(gm, id, 'carol');
	const labels = (p: Person) =>
		p.js(
			`[...document.querySelectorAll('.detail .field label')].map(e=>e.textContent.trim()).join()`
		);
	const calls = async (name: string, english: string, chinese: string) => {
		await alice.click(thing(name));
		await gm.click(thing(name));
		await soon(
			`${name} in English`,
			async () => (await labels(alice)) === english,
			() => labels(alice)
		);
		await soon(
			`${name} in Chinese`,
			async () => (await labels(gm)) === chinese,
			() => labels(gm)
		);
	};
	const set = async (label: string, text: string) => {
		await gm.click(await gm.place(`${field(label)}.querySelector('input,textarea')`));
		await gm.key('ControlOrMeta+a');
		await gm.write(text);
		await gm.key('Enter');
		await gm.settled();
	};
	const told = (what: string, p: Person, line: string) =>
		soon(
			what,
			async () => (await latest(p)).endsWith(line),
			() => latest(p)
		);

	await calls('告示', 'Text,Picture', '文字,圖片');
	await calls('挨打', 'Dice,Result', '骰子,結果');
	await calls('碼頭', 'Columns,Rows,Picture', '欄,列,圖片');
	await set('欄', '14');
	await told('the log in English', alice, '碼頭: Columns 12 → 14');
	await told('and in Chinese', gm, '碼頭：欄 12 → 14');

	const all = ['HP,Notes,Picture,Statuses,Size,Luck,一半', '生命,筆記,圖片,狀態,大小,Luck,一半'];
	await calls('小班', all[0], all[1]);
	await gm.shot('given');

	// Its name in its settings is the reader's too, and looking at it renames nothing.
	await gm.click('.detail .set|圖片');
	const called = `document.querySelector('.detail .settings input')`;
	ok('its name reads so in its settings', (await gm.js(`${called}.value`)) === '圖片');
	const before = await latest(gm);
	await gm.click(await gm.place(called));
	await gm.key('Enter');
	await gm.settled();
	ok('and stays what it is', (await latest(gm)) === before && /Picture/.test(await labels(alice)));
	await gm.click('.detail .set|圖片');

	// What a press will do, and what it did.
	const hint = (p: Person) =>
		p.js(`[...document.querySelectorAll('.window .move li')].map(e=>e.textContent).join('|')`);
	await gm.page.mouse.dblclick(...(await gm.at(thing('小班'))));
	await soon(
		'a hint calls them so',
		async () => (await hint(gm)) === '生命 改變|狀態: 回合 改變|結果：痛',
		() => hint(gm)
	);
	await gm.click('.window[aria-label="小班"] [aria-label="擲 挨打"]');
	const did = async (p: Person) => (await latest(p)).replace(/^.*?(?=(HP|生命) )/, '');
	await soon(
		'a press in English',
		async () => (await did(alice)) === 'HP 10/10 → 9/10, Statuses 中毒: 回合 3 → 2',
		() => latest(alice)
	);
	await soon(
		'and in Chinese',
		async () => (await did(gm)) === '生命 10/10 → 9/10，狀態 中毒: 回合 3 → 2',
		() => latest(gm)
	);
	const left = await gm.js(english(['Luck']));
	ok('nothing else on the page is English', !left.length, left);

	// A formula goes by the name that is kept, which the word on the page finds.
	await gm.click('.detail .set|一半');
	const formula = `document.getElementById([...document.querySelectorAll('.detail label')].find(x=>x.textContent.trim()==='公式')?.htmlFor)`;
	const half = `${field('一半')}.querySelector('output,[id]:not(label)').textContent.trim()`;
	await gm.click(await gm.place(formula));
	await gm.key('ControlOrMeta+a');
	await gm.write('=生');
	await soon('the word finds the name', async () =>
		/^HP\s*生命$/.test(await gm.js(`document.querySelector('.detail .hints button')?.innerText`))
	);
	await gm.shot('found');
	await gm.key('Tab');
	await gm.write('+1');
	await gm.key('Enter');
	ok('which is what is written', (await gm.js(`${formula}.value`)) === '=HP+1');
	await soon(
		'and read',
		async () => (await gm.js(half)) === '10',
		() => gm.js(half)
	);
});

/** What a page shows or reads aloud in English letters, but for these names. */
const english = (names: string[] = []) => `(() => {
	const seen = new Set();
	const names = ${J(names)}.sort((a, b) => b.length - a.length);
	const own = /Harness|TRPG|GM|MCP|AI|Discord|Excel|English|Language|IF(?=\\()|JSON|SVG|KB|https?:\\S*|\\d*[dD]\\d+\\S*|\\.r[ah]?\\b|\\b(Alice|Bob|Carol|Dave|Erin)\\b|Shift|Alt|Ctrl|Esc|Enter|Delete|Backspace/g;
	const add = (text) => {
		const left = names.reduce((x, n) => x.replaceAll(n, ''), text ?? '').replace(own, '');
		if (/[A-Za-z]{2}/.test(left)) seen.add(text.replace(/\\s+/g, ' ').trim());
	};
	const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	for (let n; (n = walk.nextNode()); )
		if (!n.parentElement.closest('script,style')) add(n.data);
	for (const e of document.querySelectorAll('*'))
		for (const a of ['aria-label', 'data-tip', 'placeholder', 'alt', 'aria-description'])
			add(e.getAttribute(a));
	return [...seen];
})()`;
/** What the notice that Chaosium asks for names, which no language translates. */
const OWED = [
	'Chaosium Inc',
	'Moon Design Publications LLC',
	'Fan Material Policy',
	'www.chaosium.com'
];
/** Buttons, names and headings with more text than they show. */
const CUT = `[...document.querySelectorAll('button,label,h1,h2,h3,legend,.label,.select')]
	.filter((e) => e.offsetParent && e.clientWidth > 4 && e.scrollWidth > e.clientWidth + 1 && !e.closest('.window .names'))
	.map((e) => e.textContent.trim().slice(0, 30))`;

for (const [look, screen] of [
	['system', { h: 1100 }],
	['neon', { h: 1100 }],
	['case', { h: 1100 }],
	['system', { w: 390, h: 780, mobile: true }]
] as const)
	test(`every screen in Chinese: ${look}${'mobile' in screen ? ' on a phone' : ''}`, async ({
		person
	}) => {
		const id = await make('carol', { file: J(file) });
		// Her lobby also lists a room with an English name.
		await make('carol', MILL);
		const p = await person('carol', { ...screen, locale: 'zh-TW' });
		const phone = 'mobile' in screen;
		const looks = async (what: string) => {
			await wait(150);
			const [left, cut] = [await p.js(english()), await p.js(CUT)];
			ok(`${what} has no English`, !left.length, left);
			ok(`${what} cuts nothing off`, !cut.length, cut);
			await p.shot(what);
		};
		await p.go(`${BASE}/?as=carol`);
		await p.js(`localStorage.setItem('harness-look','${look}')`);
		await p.page.reload();
		await p.until(`!!document.querySelector('.book .title')`);
		await wait(300);
		await p.shot('lobby');
		const names = await p.js(
			`[...document.querySelectorAll('.book .title, .row .names')].map(e=>e.textContent)`
		);
		const left = await p.js(english([...names, ...OWED]));
		ok('the lobby has no English but the names in it', !left.length, left);

		await p.go(`${BASE}/r/${id}?as=carol`);
		await p.until(`!!document.querySelector('.window')`);
		await looks('room');
		for (const name of ['艾妲', '酒館', '傳聞', '霧港']) {
			if (phone && !(await p.has('.tree .thing'))) {
				await p.js(`document.querySelector('[aria-label="顯示目錄"]').click()`);
				await p.until(`!!document.querySelector('.tree .thing')`);
			}
			await p.js(
				`[...document.querySelectorAll('.tree .thing')].find(e=>e.textContent.trim()===${J(name)}).click()`
			);
			await wait(200);
			if (phone) await p.js(`document.querySelector('[aria-label="顯示詳情"]')?.click()`);
			await looks(`detail-${name}`);
			// Every field's settings, one after another.
			if (name !== '艾妲') continue;
			for (const label of ['生命', '武器', '一半', '行李', '標籤', '畫像', '內文']) {
				const set = `[...document.querySelectorAll('.detail .set')].find(e=>e.textContent.trim()===${J(label)})`;
				if (!(await p.js(`!!${set}`))) {
					ok(`${label} has settings`, false);
					continue;
				}
				await p.js(`${set}.click()`);
				await looks(`settings-${label}`);
				await p.js(`${set}.click()`);
			}
		}
		if (phone) return;

		// Its sheet, arranged.
		await p.page.mouse.dblclick(...(await p.at(thing('艾妲'))));
		await p.until(`!!document.querySelector('.window[aria-label="艾妲"]')`);
		await looks('sheet');
		await p.click('.window[aria-label="艾妲"] [aria-label="編排"]');
		await looks('arranging');
		await p.page.mouse.dblclick(...(await p.at(thing('酒館'))));
		await looks('map');
	});
