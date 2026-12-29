import { byHand, open } from '../cellar';
import { BOX, CHAT, make, ok, soon, test, type Person } from '../lib';

const J = JSON.stringify;
const sheet = (name: string, more: object = {}) => ({
	...{ kind: 'character', name, fields: { HP: 7 } },
	...more
});
/** In the tree's order Ada, Cultist, Dov, Ogre and Eve: only the GM may open the Ogre. */
const holds = [
	{ kind: 'note', name: 'Rumours', fields: { Text: 'Dust' } },
	{ kind: 'backpack', name: 'Camp', open: 'all', holds: [sheet('Ada')] },
	sheet('Cultist', { seen: 'gm' }),
	sheet('Dov', { holds: [{ kind: 'item', name: 'Lantern' }] }),
	sheet('Ogre', { open: 'owner' }),
	sheet('Eve')
];
const room = (holds: object[]) =>
	make('carol', {
		file: J({ format: 1, dice: 'DiceBot', room: { kind: 'room', name: 'Crossroads', holds } })
	});
/** What a thing is called by in this room. */
const idOf = (gm: Person, name: string): string =>
	JSON.parse(gm.frames.find((f) => f.includes('"full"'))!).view.things.find((x) => x.name === name)
		.id;

/** The windows from back to front, then what is selected. */
const desk = async (p: Person) => {
	const wins: string[] = await p.js(
		`[...document.querySelectorAll('.window')].sort((a,b)=>a.style.zIndex-b.style.zIndex).map(w=>w.getAttribute('aria-label'))`
	);
	return `${wins.join(', ')} · ${await p.detail()}`;
};
const press = async (p: Person, key: string, want: string) => {
	await p.key(key);
	await soon(
		`${p.name}: ${key} leads to ${want}`,
		async () => (await desk(p)) === want,
		() => desk(p)
	);
};
/** What the list under ? says of these keys. */
const listed = async (p: Person) => {
	await p.key('?');
	await p.until(`!!document.querySelector('[role=dialog]')`);
	const all: string[] = await p.js(
		`[...document.querySelectorAll('[role=dialog] dt')].map(x=>x.textContent+' '+x.nextElementSibling.textContent)`
	);
	await p.shot('listed');
	await p.key('Escape');
	return all.filter((x) => /character/.test(x)).join('|');
};

const BOTH = 'Next character ]|Previous character [';

test('] and [ walk through the characters', async ({ person }) => {
	const id = await room(holds);
	const gm = await person('gm');
	const bob = await person('bob', { dark: true });
	await open(gm, id, 'carol');
	await open(bob, id, 'bob');
	ok('the list under ? has them', (await listed(gm)) === BOTH, await listed(gm));

	// Past the hidden one and round to the first, with one window at a time.
	for (const name of ['Ada', 'Cultist', 'Dov', 'Ogre', 'Eve', 'Ada'])
		await press(gm, ']', `${name} · ${name}`);
	await gm.shot('walked');
	await press(gm, '[', 'Eve · Eve');

	// A window opened by hand stays, and comes to the front when the walk gets there.
	await gm.click('.tree .thing|Dov', 2);
	await press(gm, '[', 'Eve, Dov, Cultist · Cultist');
	await press(gm, ']', 'Eve, Dov · Dov');
	await press(gm, ']', 'Eve, Dov, Ogre · Ogre');
	await press(gm, ']', 'Dov, Eve · Eve');
	// So does one that the walk opened, once it was closed and opened again by hand.
	await gm.click('.window[aria-label=Eve] [data-close]');
	await gm.click('.tree .thing|Eve', 2);
	await press(gm, ']', 'Dov, Eve, Ada · Ada');
	for (const name of ['Ada', 'Eve', 'Dov'])
		await gm.click(`.window[aria-label=${name}] [data-close]`);

	// With no character in front, it goes on from whoever holds what is selected.
	await gm.click('.tree .thing|Rumours', 2);
	await gm.click('.tree .thing|Lantern');
	await press(gm, ']', 'Rumours, Ogre · Ogre');

	// In a text box they are the text's.
	await gm.click(CHAT);
	await gm.click(BOX);
	for (const key of [']', '[']) await gm.key(key);
	const typed = await gm.js(`document.activeElement.value`);
	ok('in a text box they type a bracket', typed === '][', typed);
	ok('and go nowhere', (await desk(gm)) === 'Rumours, Ogre · Ogre', await desk(gm));

	// Bob sees that the Ogre is there, but not what is inside, and nothing of the Cultist.
	await bob.js(
		`window.shown=new Set();new MutationObserver(()=>document.querySelectorAll('.window').forEach(w=>shown.add(w.getAttribute('aria-label')))).observe(document.body,{childList:true,subtree:true})`
	);
	for (const name of ['Ada', 'Dov', 'Eve', 'Ada']) await press(bob, ']', `${name} · ${name}`);
	for (const name of ['Eve', 'Dov']) await press(bob, '[', `${name} · ${name}`);
	// Where he opened the Ogre himself, it goes on from there.
	await bob.click('.tree .thing|Ogre', 2);
	await press(bob, ']', 'Dov, Ogre, Eve · Eve');
	await bob.click('.window[aria-label=Ogre] [data-close]');
	// Narrow, as on a phone, one window fills the playground.
	await bob.size(390, 844);
	await bob.click('[aria-label="Show the tree"]');
	await bob.key(']');
	await bob.until(`document.querySelector('.window.front')?.getAttribute('aria-label')==='Ada'`);
	ok('the tree is out of its way', await bob.has('[aria-label="Show the tree"]'));
	await bob.shot('phone');
	const shown = await bob.js(`[...shown].sort().join()`);
	ok('his walk opened what he may open', shown === 'Ada,Dov,Eve,Ogre', shown);
	const secret = ['Cultist', idOf(gm, 'Cultist')];
	const leak = bob.frames.filter((f) => secret.some((x) => f.includes(x)));
	ok('and he was sent nothing of the hidden one, also when the GM was there', !leak.length, leak);
});

test('] and [ are there only between two characters or more', async ({ person }) => {
	const id = await room(holds.filter((x) => !['Dov', 'Eve'].includes(x.name)));
	const gm = await person('gm');
	const bob = await person('bob');
	await open(gm, id, 'carol');
	await open(bob, id, 'bob');
	ok('the GM has them', (await listed(gm)) === BOTH);
	await bob.key(']');
	await bob.key('[');
	ok('Bob may open only one, and has neither', !(await listed(bob)), await listed(bob));
	ok('nor do they do anything', (await desk(bob)) === ' · Crossroads', await desk(bob));
	await byHand(gm, { t: 'open', id: idOf(gm, 'Ogre'), who: 'all' });
	await soon('until another is opened to him', async () => (await listed(bob)) === BOTH);
	await press(bob, '[', 'Ogre · Ogre');
});
