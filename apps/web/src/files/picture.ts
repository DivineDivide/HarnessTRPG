// A sheet as a picture, drawn from what the room sent this page.
import { settle, type Box } from 'engine/layout';
import { flushSync, mount, unmount } from 'svelte';
import type { ViewThing } from '../../worker/protocol';
import type { Game } from '../game.svelte';
import { t } from '../text';
import SheetPicture from './SheetPicture.svelte';

const SCALE = 2;

const written = (blob: Blob) =>
	new Promise<string>((ok, no) => {
		const reader = new FileReader();
		reader.onload = () => ok(String(reader.result));
		reader.onerror = () => no(reader.error);
		reader.readAsDataURL(blob);
	});

/**
 * Puts each picture into the page itself, as drawing needs. A site that lets nobody read its
 * pictures leaves its address in place of one, so that the gap explains itself.
 */
const inline = (node: HTMLElement) =>
	Promise.all(
		[...node.querySelectorAll('img')].map(async (img) => {
			const address = img.src;
			try {
				const r = await fetch(address, { referrerPolicy: 'no-referrer' });
				if (!r.ok) throw new Error(String(r.status));
				img.src = await written(await r.blob());
				await img.decode();
			} catch {
				img.replaceWith(t('Picture: {address}', { address }));
			}
		})
	);

/** Every box grows to its whole value, and pushes down only what stands under it. */
function grow(node: HTMLElement): void {
	for (const tab of node.querySelectorAll<HTMLElement>('[data-tab]')) {
		const boxes = [...tab.children] as HTMLElement[];
		const items = boxes.map((el) => ({
			id: el.dataset.id!,
			box: JSON.parse(el.dataset.box!) as Box
		}));
		const heights = Object.fromEntries(boxes.map((el) => [el.dataset.id!, el.offsetHeight]));
		const tops = settle(items, heights);
		const first = Math.min(...Object.values(tops));
		for (const el of boxes) el.style.top = `${tops[el.dataset.id!] - first}px`;
		const ends = items.map(({ id }) => tops[id] - first + heights[id]);
		tab.style.height = `${Math.max(...ends)}px`;
	}
}

export async function draw(game: Game, thing: ViewThing): Promise<Blob> {
	const { toBlob } = await import('html-to-image');
	// Out of sight by its holder: what is drawn copies its own place.
	const holder = document.createElement('div');
	holder.style.cssText = 'position:fixed;top:0;left:-100000px';
	holder.inert = true;
	document.body.append(holder);
	const sheet = mount(SheetPicture, { target: holder, props: { game, thing } });
	try {
		flushSync();
		await document.fonts.ready;
		const node = holder.firstElementChild as HTMLElement;
		await inline(node);
		grow(node);
		const blob = await toBlob(node, { pixelRatio: SCALE });
		if (!blob) throw new Error('nothing was drawn');
		return blob;
	} finally {
		void unmount(sheet);
		holder.remove();
	}
}

function save(blob: Blob, name: string): void {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = name;
	a.click();
	URL.revokeObjectURL(a.href);
}

/** Copies the sheet, or saves it where the browser lets no page copy a picture. */
export async function copySheet(game: Game, thing: ViewThing): Promise<'copied' | 'saved'> {
	// Asked for at once: a browser forgets the press while the picture is drawn.
	const drawn = draw(game, thing);
	try {
		await navigator.clipboard.write([new ClipboardItem({ 'image/png': drawn })]);
		return 'copied';
	} catch {
		save(await drawn, `${thing.name}.png`);
		return 'saved';
	}
}
