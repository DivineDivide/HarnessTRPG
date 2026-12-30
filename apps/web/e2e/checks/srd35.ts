import { BASE, NEWEST, ok, soon, test } from '../lib';

const TABLES = {
	English: {
		locale: 'en-GB',
		book: '3.5 Fantasy',
		who: 'Ilen Quill',
		owner: 'Owner',
		tabs: ['Hero', 'Skills', 'Feats and features', 'Spells', 'Gear and story'],
		cast: 'Cast',
		spell: 'Magic Missile',
		slots: 'Level 1 spells',
		about: 'About this table: licence',
		goblin: 'Goblin with a spoon'
	},
	Chinese: {
		locale: 'zh-TW',
		book: '奇幻 3.5',
		who: '伊倫·奎爾',
		owner: '擁有者',
		tabs: ['英雄', '技能', '專長與特性', '法術', '裝備與故事'],
		cast: '施放',
		spell: '魔法飛彈',
		slots: '1 級法術',
		about: '關於這張桌子：授權',
		goblin: '拿湯匙的地精'
	}
};

for (const [name, w] of Object.entries(TABLES))
	test(`a crypt in 3.5 Fantasy, in ${name}`, async ({ person }) => {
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
		ok('a player is told of no hidden goblin', !(await bob.has(`.tree .thing|${w.goblin}`)));
		await bob.click(`.tree .thing|${w.about}`, 2);
		await soon('the table carries its licence', () =>
			bob.js(
				`/OPEN GAME LICENSE Version 1\\.0a/.test(document.querySelector('.window[aria-label="${w.about}"]')?.textContent)`
			)
		);

		await gm.click(`.tree .thing|${w.who}`);
		await gm.choose(w.owner, 'Bob');
		const sheet = `.window[aria-label="${w.who}"]`;
		await bob.click(`.tree .thing|${w.who}`, 2);
		for (const tab of w.tabs) {
			await bob.click(`${sheet} button.tab|${tab}`);
			await bob.until(
				`document.querySelector('${sheet} button.tab[aria-current="true"]')?.textContent.trim()==='${tab}'`,
				tab
			);
			const short = await bob.js(
				`[...document.querySelectorAll('${sheet} .stage .content')].filter(e=>e.querySelector('table,[data-row]')&&e.scrollHeight>e.clientHeight+1).map(e=>e.textContent.trim().slice(0,20))`
			);
			ok(`each table under ${tab} shows all its rows`, !short.length, short);
		}

		await bob.click(`${sheet} button.tab|${w.tabs[3]}`);
		const row = `${sheet} [data-row="magic-missile"]`;
		await bob.until(`!!document.querySelector('${row} button')`, 'his spells');
		await bob.js(`document.querySelector('${row}').scrollIntoView({ block: 'center' })`);
		await bob.click(`${row} button|${w.cast}`);
		await soon(
			'the GM reads which spell, and its DC',
			async () => new RegExp(`DC 14 · ${w.spell}`).test(await gm.js(NEWEST)),
			() => gm.js(NEWEST)
		);
		await bob.shot(`spells-${name}`);
	});
