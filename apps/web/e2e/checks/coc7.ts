import { BASE, NEWEST, ok, soon, test } from '../lib';

const TABLES = {
	English: {
		locale: 'en-GB',
		book: 'Call of Cthulhu',
		who: 'Tom Hale',
		owner: 'Owner',
		seen: 'Seen by',
		all: 'Everyone',
		more: 'Bonus dice (−1: penalty), one more',
		roll: 'Roll',
		spot: 'Spot Hidden',
		board: 'Clue board',
		about: 'About this table',
		clue: 'Torn page'
	},
	Chinese: {
		locale: 'zh-TW',
		book: '克蘇魯的呼喚',
		who: '湯姆·海爾',
		owner: '擁有者',
		seen: '誰看得到',
		all: '所有人',
		more: '獎勵骰（−1 為懲罰骰） 加一',
		roll: '檢定',
		spot: '偵查',
		board: '線索板',
		about: '關於這張桌子',
		clue: '撕下的一頁'
	}
};

for (const [name, w] of Object.entries(TABLES))
	test(`a case of Call of Cthulhu, in ${name}`, async ({ person }) => {
		const gm = await person('carol', { locale: w.locale }),
			bob = await person('bob', { locale: w.locale });
		await gm.go(`${BASE}/?as=carol`);
		await gm.until(`!!document.querySelector('.book')`, 'systems listed');
		await gm.book(w.book);
		await gm.until(
			`location.pathname.startsWith('/r/')&&!!document.querySelector('.window')`,
			'room opens'
		);
		await bob.go(`${await gm.js(`location.origin+location.pathname`)}?as=bob`);
		await bob.until(`!!document.querySelector('.window')`, 'joins');
		ok('a player is told of no hidden clue', !(await bob.has(`.tree .thing|${w.clue}`)));
		await bob.click(`.tree .thing|${w.about}`, 2);
		await soon('the table says to a player whose game it is', () =>
			bob.js(
				`/Chaosium/.test(document.querySelector('.window[aria-label="${w.about}"]')?.textContent)`
			)
		);

		await gm.click(`.tree .thing|${w.who}`);
		await gm.choose(w.owner, 'Bob');
		const sheet = `.window[aria-label="${w.who}"]`;
		await bob.click(`.tree .thing|${w.who}`, 2);
		await bob.until(`!!document.querySelector('${sheet} [data-row="spot"] button')`, 'his sheet');
		const short = await bob.js(
			`[...document.querySelectorAll('${sheet} .stage .content')].filter(e=>e.querySelector('table,[data-row]')&&e.scrollHeight>e.clientHeight+1).map(e=>e.textContent.trim().slice(0,20))`
		);
		ok('each table on the sheet shows all its rows', !short.length, short);
		// Pressed one right after the other, as a player does.
		const more = `${sheet} [aria-label="${w.more}"]`;
		await bob.js(`document.querySelector('${more}').click()`);
		await bob.js(
			`document.querySelector('${sheet} [data-row="spot"]').scrollIntoView({ block: 'center' })`
		);
		await bob.click(`${sheet} [data-row="spot"] button|${w.roll}`);
		await soon(
			'the Keeper reads how his skill went',
			async () => new RegExp(`\\d+/50\\s+${w.spot}`).test(await gm.js(NEWEST)),
			() => gm.js(NEWEST)
		);
		await soon('the bonus die went with the roll, and is spent', () =>
			bob.js(
				`document.querySelector('${more}').closest('.stepper').querySelector('input').value==='0'`
			)
		);
		await bob.shot(`sheet-${name}`);

		await gm.click(`.tree .thing|${w.clue}`);
		await gm.choose(w.seen, w.all);
		await bob.click(`.tree .thing|${w.board}`, 2);
		await soon('a clue that is found stands on the board', () => bob.has(`.tree .thing|${w.clue}`));
		await bob.shot(`board-${name}`);
	});
