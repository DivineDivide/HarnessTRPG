import { BASE, ok, soon, test } from '../lib';

test('a look is one press', async ({ person }) => {
	const p = await person('alice');
	await p.go(BASE);
	await p.until(`document.querySelectorAll('.looks input').length===7`);
	// The list of rooms above it pushes it down once it is there.
	await p.page.waitForLoadState('networkidle');
	const tall = await p.js(`document.querySelector('.looks').getBoundingClientRect().height`);
	ok('all seven stand on one line', tall < 40, tall);
	const wearing = () => p.js(`document.documentElement.dataset.look ?? 'system'`);
	await p.click(
		await p.place(`document.querySelector('.looks input[value=parchment]').parentElement`)
	);
	await soon('a press wears it', async () => (await wearing()) === 'parchment');
	await p.key('ArrowRight');
	await soon('and an arrow the next', async () => (await wearing()) === 'neon');
	await p.page.reload();
	await p.until(`!!document.querySelector('.looks :checked')`);
	ok('it stays', (await wearing()) === 'neon');
	const names = await p.js(
		`[...document.querySelectorAll('.looks input')].map(e=>e.getAttribute('aria-label')).join()`
	);
	ok('each has its name', names === 'System,Light,Dark,Grimoire,Parchment,Neon,Case file', names);
	await p.shot('looks');
});
