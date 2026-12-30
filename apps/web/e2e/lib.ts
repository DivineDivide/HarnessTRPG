// What a check is written with: people, each in a browser of their own, and what must be true.
import { strFromU8, unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { test as base, expect, type Browser, type TestInfo } from '@playwright/test';

/** The site this run started, with a database nobody else uses. */
export const BASE = process.env.E2E_SITE!;

/** Why nobody can try a room without an account on this machine, if so. */
export const NO_VISITORS = process.env.E2E_NO_VISITORS;

/** How long anything may take: all the time in the world, for a computer that is busy. */
const PATIENCE = 10_000;

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The box in which people say things and roll dice, and an expression for the newest line. */
export const BOX = '.side .box input';
export const NEWEST = `[...document.querySelectorAll('[role=log] [role=group]')].at(-1)?.ariaLabel`;

export type At = [x: number, y: number];
/** CSS, or `css|text` for the one element that says just that. */
type Where = string | At;
export interface Screen {
	w?: number;
	h?: number;
	mobile?: boolean;
	dark?: boolean;
	/** The detail as a first visitor meets it. Else every part of it is open, for a story to use. */
	folded?: boolean;
	/** What their browser is set to, such as zh-TW. */
	locale?: string;
}

/** One thing that must be true. When it isn't, the story goes on and the run fails. */
export function ok(what: string, pass: unknown, got?: unknown) {
	const said = pass || got === undefined ? what : `${what} · got ${JSON.stringify(got)}`;
	expect.soft(!!pass, said).toBe(true);
}

/**
 * The same for what may still be on its way: a busy machine is slow, not wrong. Never for what must
 * not be: `ok` looks once, and this would wait until a leak or a wrong yes had gone by.
 */
export async function soon(what: string, read: () => Promise<unknown>, got?: () => unknown) {
	const end = Date.now() + PATIENCE;
	let pass = await read();
	while (!pass && Date.now() < end) {
		await wait(40);
		pass = await read();
	}
	ok(what, pass, pass ? undefined : await got?.());
}

/** Alice, Bob and a hidden Cultist at an old mill: the room that most stories happen in. */
export const MILL = {
	file: readFileSync(new URL('../worker/testing/mill-creek.json', import.meta.url), 'utf8')
};

/** A room from one of the site's systems or from a file, by its id. */
export async function make(as: string, body: { system: string } | { file: string }) {
	const res = await fetch(`${BASE}/api/rooms?as=${as}`, {
		method: 'POST',
		body: JSON.stringify(body)
	});
	const { id, error } = await res.json();
	if (!id) throw new Error(JSON.stringify(error));
	return id as string;
}

/** The element meant by `css|text`, as an expression for the page. */
const the = (sel: string) => {
	const [css, text] = sel.split('|').map((part) => JSON.stringify(part));
	return text === undefined
		? `document.querySelector(${css})`
		: `[...document.querySelectorAll(${css})].find((e) =>
			e.textContent.trim() === ${text} || e.dataset.tip?.startsWith(${text} + ' ('))`;
};

/** Where it is once it can be seen and stands still, or a second later if it never does. */
const still = (element: string, fx: number, fy: number) => `(async () => {
	const began = performance.now();
	for (let last; performance.now() - began < ${PATIENCE}; ) {
		const e = ${element};
		e?.scrollIntoView({ block: 'nearest' });
		const { x, y, width, height } = e?.getBoundingClientRect() ?? {};
		const now = width && height ? [x, y, width, height].join() : '';
		if (now && (now === last || performance.now() - began > 1000))
			return [x + width * ${fx}, y + height * ${fy}];
		last = now;
		await new Promise(requestAnimationFrame);
	}
})()`;

/** The tab of the chat. */
export const CHAT = '.side .tabs button:last-child';

const NATIVE = `[
	...[...document.querySelectorAll('select,datalist,dialog,progress,meter,input[type=checkbox]:not(.looks *),input[type=radio]:not(.looks *),input[type=number],input[type=range],[title]')],
	...[...document.querySelectorAll('button,input,textarea')].filter((e) => {
		const c = getComputedStyle(e);
		return (c.appearance !== 'none' && !e.hidden) || !/Archivo|Spectral/.test(c.fontFamily);
	})
].map((e) => e.outerHTML.slice(0, 80))`;

/** The parts of the detail that fold, and what the + of two of them opens. */
const PARTS = 'around access fields fields+ holds holds+ more people table files you agent'.split(
	' '
);

async function join(browser: Browser, info: TestInfo, name: string, screen: Screen) {
	const { w = 1360, h = 800, mobile = false, dark = false, folded, locale = 'en-US' } = screen;
	const context = await browser.newContext({
		viewport: { width: w, height: h },
		locale,
		colorScheme: dark ? 'dark' : 'light',
		isMobile: mobile,
		hasTouch: mobile
	});
	if (!folded)
		await context.addInitScript(
			(open) => (localStorage['harness-detail'] ??= open),
			JSON.stringify(Object.fromEntries(PARTS.map((id) => [id, true])))
		);
	const page = await context.newPage();
	const session = await context.newCDPSession(page);
	const cdp = session.send.bind(session);
	/** Every message the room sent this page: what it must not hear is looked for here. */
	const frames: string[] = [];
	const sent: string[] = [];
	const errors: string[] = [];
	page.on('websocket', (ws) => {
		if (!ws.url().includes('/api/')) return;
		ws.on('framereceived', (f) => f.payload !== 'pong' && frames.push(`${f.payload}`));
		ws.on('framesent', (f) => {
			const mid = /"mid":("[^"]+")/.exec(`${f.payload}`)?.[1];
			if (mid) sent.push(mid);
		});
	});
	page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
	// Not `console`, which also tells of every request that failed, as some here are meant to.
	session.on('Runtime.consoleAPICalled', (e) => {
		if (e.type === 'error') errors.push(e.args.map((a) => a.value ?? a.description).join(' '));
	});
	await cdp('Runtime.enable');

	const js = (x: string): Promise<any> => page.evaluate(x);
	const until = async (x: string, what = x, ms = PATIENCE) => {
		await page.waitForFunction(x, undefined, { timeout: ms, polling: 40 }).catch(() => {
			throw new Error(`${name}: never: ${what}`);
		});
		return true;
	};
	/** Where an element is, by an expression that finds it. */
	const place = async (element: string, fx = 0.5, fy = 0.5, what = element): Promise<At> => {
		const found = await js(still(element, fx, fy));
		if (!found) throw new Error(`${name}: missing ${what}`);
		return found;
	};
	const at = (sel: string, fx?: number, fy?: number) => place(the(sel), fx, fy, sel);
	const has = (sel: string) => js(`!!${the(sel)}`) as Promise<boolean>;
	/** Waits until the room has answered all this page sent, and the others have heard of it. */
	const settled = async () => {
		const answered = (mid: string) => frames.some((f) => f.includes('"ack"') && f.includes(mid));
		for (const end = Date.now() + PATIENCE; !sent.every(answered); await wait(20))
			if (Date.now() > end) throw new Error(`${name}: the room never answered`);
		await wait(150);
	};
	const spot = (where: Where) => (typeof where === 'string' ? at(where) : where);
	const click = async (where: Where, clickCount = 1) => {
		const [x, y] = await spot(where);
		await page.mouse.click(x, y, { clickCount });
		await wait(60);
	};
	const hover = async (where: Where) => page.mouse.move(...(await spot(where)));
	const drag = async (from: Where, to: Where, midway?: () => Promise<unknown>) => {
		const [a, b] = [await spot(from), await spot(to)];
		await page.mouse.move(...a);
		await page.mouse.down();
		await page.mouse.move(...b, { steps: 8 });
		await midway?.();
		await page.mouse.up();
		await wait(120);
	};
	const key = (keys: string) => page.keyboard.press(keys);
	const write = (text: string) => page.keyboard.insertText(text);
	const type = async (sel: string, text: string) => {
		await click(sel);
		await js(`document.activeElement.select?.()`);
		await write(text);
		await key('Enter');
		await wait(120);
	};
	const field = (label: string) =>
		`[...document.querySelectorAll('label')].find(x=>x.textContent.trim()===${JSON.stringify(label)})?.htmlFor`;
	const choose = async (label: string, value: string) => {
		await until(`!!${field(label)}`, `the field ${label}`);
		await click('#' + (await js(field(label))));
		await click(`.list:popover-open [role=option]|${value}`);
		await wait(120);
	};
	const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: At) =>
		cdp('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
	const touch = async (a: At, b: At, holdMs = 0) => {
		await finger('touchStart', a);
		await wait(holdMs);
		for (let i = 1; i <= 8; i++) {
			await finger('touchMove', [a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]);
			await wait(16);
		}
		// Lifted while it moves, it flicks, and Chrome on Linux ignores a tap for half a second after.
		await wait(100);
		await finger('touchEnd');
		await wait(200);
	};
	const tap = async (sel: string) => {
		await finger('touchStart', await at(sel));
		await finger('touchEnd');
		await wait(120);
	};
	/** Waits until this page has heard nothing for a while, so that what comes next can be counted. */
	const quiet = async () => {
		for (let heard = -1; heard !== frames.length; await wait(600)) heard = frames.length;
	};
	return {
		...{ name, page, frames, errors, cdp, js, until, place, at, has, settled, quiet },
		...{ click, hover, drag, key, write, type, choose, touch, tap },
		go: (url: string) => page.goto(url, { waitUntil: 'commit' }),
		size: (width: number, height: number) => page.setViewportSize({ width, height }),
		/** Controls the browser drew, or in a font that isn't ours. There must be none. */
		native: () => js(NATIVE) as Promise<string[]>,
		/** The room's file that this saves: its name, its bytes, the room's text and what is beside it. */
		saves: async (does: () => Promise<unknown>) => {
			const came = page.waitForEvent('download', { timeout: PATIENCE });
			await does();
			const file = await came;
			const bytes = readFileSync(await file.path());
			const { 'data.json': room, ...beside } = unzipSync(bytes);
			const text = strFromU8(room);
			return { name: file.suggestedFilename(), bytes, text, beside: Object.keys(beside).sort() };
		},
		/** What this shows of a file: a line for each kind of thing, `!` where some stays behind. */
		lines: () =>
			js(
				`[...document.querySelectorAll('[role=dialog] [data-part]')].map((e)=>e.querySelector('b').textContent+(e.querySelector('.alert')?'!':''))`
			) as Promise<string[]>,
		/** What the list with this label shows. */
		picked: (label: string) =>
			js(`document.getElementById(${field(label)}).textContent.trim()`) as Promise<string>,
		/** Opens a table in the detail, which starts as how many rows it has. */
		unroll: async (label: string) =>
			click(
				await place(
					`[...document.querySelectorAll('.detail .field')].find(x=>x.querySelector('label')?.textContent.trim()===${JSON.stringify(label)})?.querySelector('.rows')`
				)
			),
		/** Opens a system from the lobby's shelf. */
		book: (title: string) => click(`.book .title|${title}`),
		/** The log, latest first, each line in one sentence however it is drawn. */
		log: () =>
			js(
				`[...document.querySelectorAll('[role=log] [role=group]')].map(l=>l.ariaLabel.replace(/\\s+/g,' ').trim()).reverse()`
			) as Promise<string[]>,
		/** Says something in the chat, or rolls, and goes back to the detail. */
		say: async (text: string) => {
			await click(CHAT);
			await type(BOX, text);
			await click('.side .tabs button:first-child');
		},
		/** The name of what the detail shows. */
		detail: () =>
			js(
				`(e=>e?.value??e?.textContent??'')(document.querySelector('.side input.name, .side h2.name'))`
			) as Promise<string>,
		toast: () =>
			js(
				`document.querySelector('[role=alert]')?.childNodes[0].textContent.trim()??''`
			) as Promise<string>,
		/** A picture for a person to look at, taken only when asked for with SHOTS=1. */
		shot: async (as: string) => {
			if (process.env.SHOTS) await page.screenshot({ path: info.outputPath(`${as}.png`) });
		}
	};
}

export type Person = Awaited<ReturnType<typeof join>>;

export const test = base.extend<{
	person: (name: string, screen?: Screen) => Promise<Person>;
}>({
	person: async ({ browser }, use, info) => {
		const people: Person[] = [];
		await use(async (name, screen = {}) => {
			const p = await join(browser, info, name, screen);
			people.push(p);
			return p;
		});
		const errors = people.flatMap((p) => p.errors.map((e) => `${p.name}: ${e}`));
		ok('no page threw', !errors.length, errors);
		if (info.errors.length)
			for (const { name, page } of people) {
				const path = info.outputPath(`${name}.png`);
				await page.screenshot({ path }).catch(() => {});
				info.attachments.push({ name, path, contentType: 'image/png' });
			}
		await Promise.all(people.map((p) => p.page.context().close()));
	}
});
