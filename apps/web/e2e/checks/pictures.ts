import { BASE, make, ok, soon, test, wait, type Person } from '../lib';
import { show } from '../cellar';

const FOLD = `[...document.querySelectorAll('header .fold')].find(b=>/^Your pictures/.test(b.textContent.trim()))`;
const words = (p: Person) =>
	p.js(`(${FOLD}?.closest('.part').innerText??'').replace(/\\s+/g,' ').trim()`);
/** The small pictures there are, in order, by address. */
const grid = (p: Person): Promise<string[]> =>
	p.js(`[...document.querySelectorAll('header .part li img')].map(i=>i.getAttribute('src'))`);
const bin = (address: string) => `li:has(> img[src="${address}"]) .foot button`;
/** What has the keyboard, by what it is called. */
const focused = (p: Person) =>
	p.js(`(e=>e.ariaLabel??e.innerText.replace(/\\s+/g,' ').trim())(document.activeElement)`);
/** Presses Tab until what is so called has the keyboard, as somebody without a mouse would. */
async function reach(p: Person, what: RegExp, keys = 'Tab') {
	for (let i = 0; i < 60; i++) {
		if (what.test(await focused(p))) return;
		await p.key(keys);
	}
	throw new Error(`${p.name}: ${keys} never reaches ${what}`);
}
const lobby = async (p: Person, as: string) => {
	await p.go(BASE);
	await p.until(`!!document.querySelector('#me')`);
	await p.choose('You are', as);
	// Until then the page still shows whoever it opened as, pictures and all.
	await p.until(`document.querySelector('#me').textContent.trim()==='${as}'`, `${as}'s lobby`);
};
/** Presses too small for a finger, among what this part has. */
const small = (p: Person) =>
	p.js(
		`[...document.querySelectorAll('header .part button')].map(b=>[b.ariaLabel??b.innerText,b.getBoundingClientRect()]).filter(([,r])=>r.height<42||r.width<42).map(([what,r])=>what+' '+r.width+'x'+r.height)`
	);

test('a person sees the pictures they sent, and removes one', async ({ person }) => {
	const picture = (label: string) => ({ id: label.toLowerCase(), label, kind: 'image', value: '' });
	const room = {
		...{ kind: 'room', name: 'Handouts' },
		holds: [{ kind: 'note', name: 'Letter', fields: ['Seal', 'Coast'].map(picture) }]
	};
	const id = await make('alice', { file: JSON.stringify({ format: 2, dice: 'DiceBot', room }) });
	const of = (label: string) =>
		`[...document.querySelectorAll('.detail .field')].find(x=>x.querySelector('label')?.textContent.trim()==='${label}')`;
	/** Noise, which nobody else has sent and which weighs something. */
	const send = async (p: Person, label: string, side: number) => {
		await p.js(`(async()=>{
			const c=new OffscreenCanvas(${side},${side}),x=c.getContext('2d'),d=x.createImageData(${side},${side});
			for(let i=0;i<d.data.length;i++)d.data[i]=i%4===3?255:(i/${side * 4}%256+Math.random()*90)|0;
			x.putImageData(d,0,0);
			const t=new DataTransfer();t.items.add(new File([await c.convertToBlob()],'a.png',{type:'image/png'}));
			${of(label)}.querySelector('[role=group]').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:t}))
		})()`);
		await p.until(`!!${of(label)}.querySelector('img')?.naturalWidth`, `the picture of ${label}`);
		return (await p.js(`${of(label)}.querySelector('img').getAttribute('src')`)) as string;
	};
	const enter = async (p: Person, as: string) => {
		await p.go(`${BASE}/r/${id}?as=${as}`);
		await p.until(`!!document.querySelector('.room')`);
		await show(p, 'Letter');
	};
	/** Whether the room shows a picture there, once it has tried. */
	const drawn = async (p: Person, label: string) => {
		await p.until(`!!${of(label)}?.querySelector('img')?.complete`, `the end of ${label}`);
		return (await p.js(`${of(label)}.querySelector('img').naturalWidth`)) > 0;
	};
	const kept = async (as: string) =>
		(await fetch(`${BASE}/api/pictures?as=${as}`)).json() as Promise<{
			pictures: { address: string; bytes: number }[];
		}>;
	/**
	 * The MB that the line says are used, and those the list adds up to. Not what the site says now:
	 * other stories send pictures as Alice too.
	 */
	const sums = async (): Promise<[number, number]> => {
		const said = /pictures ([\d.]+) of 50 MB/.exec(await words(alice))?.[1];
		const all = await alice.js(
			`[...document.querySelectorAll('header .part li .foot')].map(e=>parseFloat(e.innerText)*(/MB/.test(e.innerText)?1000:1)).reduce((a,b)=>a+b,0)/1000`
		);
		return [Number(said), all];
	};
	const agree = ([said, all]: [number, number]) => Math.abs(said - all) < 0.11;

	const alice = await person('alice', { h: 1000 });
	await enter(alice, 'alice');
	const seal = await send(alice, 'Seal', 300);
	const coast = await send(alice, 'Coast', 1000);
	await alice.settled();

	// By key alone, in the look that a first visitor has.
	await lobby(alice, 'Alice');
	await alice.until(`!!${FOLD}`, 'her pictures');
	const line = await words(alice);
	ok(
		'one folded line says how much is used',
		/^Your pictures \d+(\.\d)? of 50 MB$/.test(line),
		line
	);
	ok('and no picture is there before it is unfolded', !(await grid(alice)).length);
	await alice.shot('folded');
	await reach(alice, /^Your pictures/);
	await alice.key('Enter');
	const mine = async () => (await grid(alice)).filter((a) => a === seal || a === coast);
	await soon(
		'unfolded, it shows both, the larger first',
		async () => (await mine()).join() === [coast, seal].join(),
		mine
	);
	ok('the sum stays in sight', (await words(alice)).startsWith(line), await words(alice));
	ok('and is what they weigh', agree(await sums()), await sums());
	await soon('and both are drawn', () =>
		alice.js(
			`${JSON.stringify([coast, seal])}.every(a=>document.querySelector('header li img[src="'+a+'"]').naturalWidth)`
		)
	);
	const sizes = async () => {
		const said = (a: string) =>
			alice.js(`document.querySelector('${bin(a)}').closest('.foot').innerText.trim()`);
		return [await said(coast), await said(seal)].join();
	};
	const weigh = async () => {
		const { pictures } = await kept('alice');
		const kb = (a: string) => Math.ceil(pictures.find((p) => p.address === a)!.bytes / 1000);
		return `${kb(coast)} KB,${kb(seal)} KB`;
	};
	ok('each says its size', (await sizes()) === (await weigh()), [await sizes(), await weigh()]);
	await alice.shot('open');

	const nth = (await grid(alice)).indexOf(coast) + 1;
	await reach(alice, new RegExp(`^Remove picture ${nth}$`));
	await alice.key('Enter');
	await soon(
		'removing asks first, and Enter would keep it',
		async () => (await focused(alice)) === 'Keep',
		() => focused(alice)
	);
	ok(
		'it says what becomes of the rooms',
		/Rooms that show it will show none from then on\./.test(await words(alice)),
		await words(alice)
	);
	await alice.shot('asks');
	ok(
		'no browser-made control',
		(await alice.native()).length === 0,
		await alice.native().then(String)
	);
	await alice.key('Escape');
	await soon(
		'Escape keeps it, and the keyboard is back where it was',
		async () => (await focused(alice)) === `Remove picture ${nth}`,
		() => focused(alice)
	);
	ok(
		'nothing is gone yet',
		(await kept('alice')).pictures.some((p) => p.address === coast)
	);
	await alice.key('Enter');
	await reach(alice, /^Remove$/, 'Shift+Tab');
	await alice.key('Enter');
	await soon(
		'a yes takes it out of the list',
		async () => (await mine()).join() === seal,
		() => mine()
	);
	ok('and out of the sum', agree(await sums()), await sums());
	await soon(
		'the keyboard goes on with the next one',
		async () => (await focused(alice)) === `Remove picture ${nth}`,
		() => focused(alice)
	);
	ok('its bytes are gone', (await fetch(BASE + coast)).status === 404);

	// Bob sent none.
	const bob = await person('bob');
	await enter(bob, 'bob');
	ok('the room shows Bob the picture that is left', await drawn(bob, 'Seal'));
	ok('and none where the other was', !(await drawn(bob, 'Coast')));
	await bob.js(`${of('Coast')}.scrollIntoView()`);
	await bob.shot('room');
	await enter(alice, 'alice');
	ok('nor does her own browser, which had kept it', !(await drawn(alice, 'Coast')));
	await lobby(bob, 'Bob');
	await bob.until(`!!document.querySelector('header li')`, 'his rooms');
	await wait(300);
	ok('Bob sees no pictures, nor that there could be any', !(await bob.js(`!!${FOLD}`)));
	ok(
		'nor was he told of hers',
		!JSON.stringify(await kept('bob')).includes(seal) && !(await kept('bob')).pictures.length
	);

	// By finger, on a phone.
	const phone = await person('phone', { w: 390, h: 844, mobile: true });
	await lobby(phone, 'Alice');
	await phone.until(`!!${FOLD}`, 'her pictures');
	await phone.tap('header .fold');
	await phone.until(`!!document.querySelector(${JSON.stringify(bin(seal))})`, 'the grid');
	await phone.tap(bin(seal));
	await phone.until(`!!document.querySelector('header .ask')`, 'the question');
	await phone.shot('by-finger');
	ok('nothing is too small for a finger', !(await small(phone)).length, await small(phone));
	ok(
		'no sideways scroll on a phone',
		(await phone.js('document.documentElement.scrollWidth')) === 390
	);
	// Under it is the picker of looks, which a tap must not reach.
	const look = await phone.js(`document.documentElement.dataset.look`);
	await phone.tap('header .ask button|Keep');
	await phone.until(`!document.querySelector('header .ask')`, 'kept');
	ok('a tap keeps it', (await grid(phone)).includes(seal));
	await phone.tap(bin(seal));
	await phone.tap('header .ask button|Remove');
	await soon('and a tap removes it', async () => !(await grid(phone)).includes(seal));
	ok('and nothing under it', (await phone.js(`document.documentElement.dataset.look`)) === look);
});

test('many pictures, nearly full, and none', async ({ person }) => {
	// A list as the site would send it, since 48 MB would take the whole run's time to send.
	const MB = 1_000_000;
	let left = Array.from({ length: 150 }, (_, i) => ({
		name: `${i}.svg`,
		address: `/api/pictures/${i}.svg`,
		bytes: i ? 300_000 : 3_250_000
	}));
	let refuse = true;
	const loaded = new Set<string>();
	const dave = await person('dave', { dark: true });
	await dave.page.route(/\/api\/pictures/, async (route) => {
		const name = /pictures\/(\d+\.svg)/.exec(route.request().url())?.[1];
		if (route.request().method() === 'DELETE') {
			const said = 'The server is not answering.';
			if (refuse) return route.fulfill({ status: 500, json: { error: said, said } });
			left = left.filter((p) => p.name !== name);
			return route.fulfill({ json: {} });
		}
		if (!name) {
			const bytes = left.reduce((all, p) => all + p.bytes, 0);
			return route.fulfill({ json: { pictures: left, bytes, most: 50 * MB } });
		}
		loaded.add(name);
		const hue = parseInt(name) * 37;
		return route.fulfill({
			contentType: 'image/svg+xml',
			body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 60" width="90" height="60"><path fill="hsl(${hue} 40% 55%)" d="M0 0h90v60H0z"/><circle cx="45" cy="30" r="22" fill="hsl(${hue + 120} 50% 35%)"/></svg>`
		});
	});
	await lobby(dave, 'Dave');
	await dave.until(`!!${FOLD}`, 'his pictures');
	await soon(
		'over nine tenths, the line says so in words',
		async () => (await words(dave)) === 'Your pictures 48 of 50 MB, nearly full',
		() => words(dave)
	);
	ok('no picture has loaded', !loaded.size, [...loaded]);
	const looks = ['system', 'grimoire', 'case', 'neon'];
	for (const look of looks) {
		await dave.js(`document.querySelector('.looks input[value=${look}]').click()`);
		ok(
			`the whole line shows in ${look}`,
			await dave.js(
				`(e=>e.scrollWidth<=e.clientWidth&&e.scrollHeight<=e.clientHeight)(${FOLD}.querySelector('.glance'))`
			)
		);
		await dave.shot(`${look}-folded`);
	}
	await dave.click('header .fold');
	await dave.until(`document.querySelectorAll('header .part li').length===150`, 'the grid');
	await soon('the first ones load', async () => loaded.has('0.svg'));
	await wait(500);
	ok('and those far below do not', !loaded.has('149.svg') && loaded.size < 120, loaded.size);
	await dave.click('[aria-label="Remove picture 2"]');
	for (const look of looks) {
		await dave.js(`document.querySelector('.looks input[value=${look}]').click()`);
		await dave.js(`scrollTo(0,0)`);
		await dave.shot(look);
	}
	await dave.click('header .ask button|Remove');
	await soon(
		'what the site refuses is said where it was asked',
		async () =>
			(await dave.js(`document.querySelector('header .ask [role=alert]')?.innerText`)) ===
			'The server is not answering.'
	);
	ok('and the picture stays', (await grid(dave)).length === 150);
	await dave.js(`document.querySelector('header .part li:last-child').scrollIntoView()`);
	await soon('the last ones load as they come into view', async () => loaded.has('149.svg'));

	// The last one goes, and with it all that spoke of pictures.
	refuse = false;
	left = left.slice(0, 1);
	await dave.js(`scrollTo(0,0);document.dispatchEvent(new Event('visibilitychange'))`);
	await soon(
		'a page looked at again knows what was sent or removed meanwhile',
		async () => (await words(dave)).startsWith('Your pictures 3.3 of 50 MB 3.3 MB'),
		() => words(dave)
	);
	await dave.click('[aria-label="Remove picture 1"]');
	await dave.click('header .ask button|Remove');
	await soon('without pictures, there is no line', async () => !(await dave.js(`!!${FOLD}`)));

	// Someone trying a room has an account of sorts, and pictures never.
	const guest = await person('guest');
	const asked: string[] = [];
	guest.page.on('request', (r) => /\/api\/pictures/.test(r.url()) && asked.push(r.url()));
	const me = { id: 'g', name: 'Guest', guest: true };
	await guest.page.route(/\/api\/me/, (r) => r.fulfill({ json: { me, google: '', trial: null } }));
	await guest.page.route(/\/api\/rooms/, (r) => r.fulfill({ json: [] }));
	await guest.go(BASE);
	await guest.until(
		`[...document.querySelectorAll('h2')].some(h=>h.textContent==='Your rooms')`,
		'the lobby of a guest'
	);
	await wait(300);
	ok('a guest sees no heading', !(await guest.js(`!!${FOLD}`)));
	ok('and nothing is asked for them', !asked.length, asked);
});
