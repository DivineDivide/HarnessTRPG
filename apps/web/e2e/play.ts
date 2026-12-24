// A table to try by hand: the site of this folder with an empty database, a Mill Creek room, and
// two windows side by side, Carol who runs it and Bob who plays.
import { chromium } from '@playwright/test';
import start from './site.ts';

const close = await start();
const site = process.env.E2E_SITE!;
const made = await fetch(`${site}/api/rooms?as=carol`, {
	method: 'POST',
	headers: { Origin: site },
	body: JSON.stringify({ system: 'mill-creek' })
});
const { id } = (await made.json()) as { id: string };

/** Joins the room, does something there and leaves. */
async function visit(
	as: string,
	act = (_: WebSocket, _things: { id: string; name: string }[]) => {}
) {
	const ws = new WebSocket(`${site.replace('http', 'ws')}/api/rooms/${id}/ws?as=${as}`);
	const next = () =>
		new Promise<MessageEvent>((r) => ws.addEventListener('message', r, { once: true }));
	act(ws, JSON.parse((await next()).data).view.things);
	return { next, leave: () => ws.close() };
}
// Bob's character is his, once the room knows Bob.
(await visit('bob')).leave();
const carol = await visit('carol', (ws, things) => {
	const his = things.find((t) => t.name === 'Bob')!.id;
	ws.send(JSON.stringify({ mid: 'his', t: 'owner', id: his, owner: 'bob' }));
});
await carol.next();
carol.leave();

const browser = await chromium.launch({
	channel: process.env.E2E_BROWSER ?? 'chrome',
	headless: false,
	ignoreDefaultArgs: ['--enable-automation']
});
const room = `${site}/r/${id}`;
for (const [i, as] of ['carol', 'bob'].entries()) {
	const context = await browser.newContext({ viewport: null });
	const page = await context.newPage();
	await page.goto(`${room}?as=${as}`);
	const screen = await page.evaluate('({ w: screen.availWidth, h: screen.availHeight })');
	const { w, h } = screen as { w: number; h: number };
	const cdp = await context.newCDPSession(page);
	const { windowId } = await cdp.send('Browser.getWindowForTarget');
	const width = Math.floor(w / 2);
	await cdp.send('Browser.setWindowBounds', {
		windowId,
		bounds: { left: i * width, top: 0, width, height: h }
	});
	page.on('close', () => browser.contexts().every((c) => !c.pages().length) && browser.close());
}
console.log(`
Left: Carol, who runs the game. Right: Bob, who plays.
More people: ${room}?as=alice, or dave, or erin
Close both windows to end. The room goes with them.`);
await new Promise((done) => browser.on('disconnected', done));
await close();
process.exit();
