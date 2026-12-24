// Long text in a box on a sheet, a page at a time. It runs on in columns, each as wide as the
// box, so the browser breaks it wherever it may and never through a line.
import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { boxAround, roomBelow, zoomOf } from '../room';

/** Between two pages, in px. */
const GAP = 24;
/** What the buttons take below it. */
const FOOT = 28;
/** Less than this is no page: it scrolls, as a short text in a low box does. */
const LEAST = 44;

export class Pages {
	count = $state(1);
	at = $state(0);
	private el: HTMLElement | undefined;

	readonly flip = (by: number) => this.show(this.at + by);

	readonly keys = (e: KeyboardEvent) => {
		const by = { PageDown: 1, PageUp: -1 }[e.key];
		if (!by || this.count < 2) return;
		e.preventDefault();
		this.flip(by);
	};

	/** On what holds the text, inside whatever draws its edges. */
	readonly on: Attachment<HTMLElement> = (el) => {
		const box = boxAround(el);
		if (!box) return;
		this.el = el;
		const measure = () => untrack(() => this.measure(el, box));
		measure();
		const resized = new ResizeObserver(measure);
		resized.observe(box);
		const written = new MutationObserver(measure);
		written.observe(el, { childList: true, subtree: true });
		// A picture has its height once it is here, and so has a look's own font.
		el.addEventListener('load', measure, true);
		document.fonts.addEventListener('loadingdone', measure);
		const ends = [
			() => resized.disconnect(),
			() => written.disconnect(),
			() => document.fonts.removeEventListener('loadingdone', measure)
		];
		// What the keys reach shows its page, whole.
		el.addEventListener('focusin', (e) => {
			const left = (e.target as Element).getBoundingClientRect().left;
			const from = (left - el.getBoundingClientRect().left) / zoomOf(el) + el.scrollLeft;
			if (this.count > 1) this.show(Math.floor(from / this.step));
		});
		el.addEventListener('scroll', () => this.show(this.at));
		return () => ends.forEach((end) => end());
	};

	private get step(): number {
		return this.el!.clientWidth + GAP;
	}

	private show(page: number) {
		this.at = Math.min(this.count - 1, Math.max(0, page));
		const left = this.at * this.step;
		if (this.el && Math.abs(this.el.scrollLeft - left) > 1) this.el.scrollLeft = left;
	}

	private measure(el: HTMLElement, box: HTMLElement) {
		el.removeAttribute('data-paged');
		const edge =
			el.parentElement!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
		const room = Math.floor(roomBelow(box, el, edge / zoomOf(el)));
		if (el.offsetHeight <= room || room - FOOT < LEAST) this.count = 1;
		else {
			el.style.setProperty('--room', `${room - FOOT}px`);
			el.style.setProperty('--gap', `${GAP}px`);
			el.setAttribute('data-paged', '');
			this.count = Math.max(1, Math.round((el.scrollWidth + GAP) / this.step));
		}
		this.show(this.at);
	}
}
