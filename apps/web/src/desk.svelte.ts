import type { View } from 'engine/view';

export interface Win {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	/** The highest is in front. Kept apart from the list's order, so raising one moves no element. */
	z: number;
	full?: boolean;
	/** A scene drawn as a list of what it holds instead of its map. */
	list?: boolean;
	/** A scene drawn as the scenes inside it. */
	places?: boolean;
}

export const MIN = { w: 220, h: 140, title: 38 };
const ROOMY = { w: 680, h: 600 };
/** One square of a scene's map. */
export const CELL = 48;
export const NARROW = 700;

/** One person's own arrangement of the room, kept in their browser and never sent. */
export class Desk {
	wins = $state<Win[]>([]);
	selected = $state('');
	folded = $state<Record<string, boolean>>({});
	/** The tab each sheet shows. */
	tabs = $state<Record<string, string>>({});
	/** Where each tab is looked at, by its sheet and tab, once it was moved or zoomed. */
	views = $state<Record<string, View>>({});
	/** The thing whose sheet is being arranged here. Not kept, so a reload is back in play. */
	arranging = $state('');
	left = $state(true);
	right = $state(true);
	/** The right pane shows the chat, and not the detail. */
	chat = $state(false);
	/** What the chat shows. */
	kinds = $state({ action: true, chat: true, dice: true });
	/** The playground's size. */
	width = $state(0);
	height = $state(0);
	narrow = $state(innerWidth <= NARROW);
	/** Where a dragged window would land at an edge. */
	snap = $state<{ x: number; y: number; w: number; h: number } | null>(null);
	readonly fresh: boolean;

	constructor(private readonly key: string) {
		let kept: Partial<Desk> | null = null;
		try {
			kept = JSON.parse(localStorage.getItem(key) ?? 'null');
		} catch {
			// An unreadable layout is only a layout.
		}
		this.fresh = !kept;
		if (kept) {
			this.wins = kept.wins ?? [];
			this.selected = kept.selected ?? '';
			this.folded = kept.folded ?? {};
			this.tabs = kept.tabs ?? {};
			this.views = kept.views ?? {};
			this.chat = kept.chat ?? false;
			this.kinds = { ...this.kinds, ...kept.kinds };
		}
		this.left = !this.narrow && (kept?.left ?? true);
		this.right = !this.narrow && (kept?.right ?? true);
	}

	keep(): void {
		const { wins, selected, folded, tabs, views, left, right, chat, kinds } = this;
		const all = { wins, selected, folded, tabs, views, left, right, chat, kinds };
		const kept = JSON.stringify(all);
		try {
			localStorage.setItem(this.key, kept);
		} catch {
			// A browser that keeps nothing still plays.
		}
	}

	win(id: string): Win | undefined {
		return this.wins.find((w) => w.id === id);
	}

	get top(): Win | undefined {
		return this.wins.reduce<Win | undefined>((a, b) => (a && a.z > b.z ? a : b), undefined);
	}

	raise(id: string): void {
		const w = this.win(id);
		if (w && this.top !== w) w.z = (this.top?.z ?? 0) + 1;
	}

	select(id: string): void {
		this.selected = id;
		this.raise(id);
	}

	open(id: string, size: [number, number], at?: { x: number; y: number }): void {
		if (!this.win(id)) {
			const [w, h] = size.map((n, i) => Math.min(n, (i ? this.height : this.width) - 20));
			const step = (this.wins.length % 8) * 32 + 20;
			this.wins.push({
				id,
				w: Math.max(MIN.w, w),
				h: Math.max(MIN.h, h),
				x: Math.min(at ? at.x - 60 : step, Math.max(4, this.width - w - 8)),
				y: Math.min(at ? at.y - 16 : step, Math.max(4, this.height - h - 8)),
				z: 0
			});
		}
		this.selected = id;
		this.raise(id);
		if (this.narrow) this.left = this.right = false;
	}

	close(id: string): void {
		this.wins = this.wins.filter((w) => w.id !== id);
		if (this.arranging === id) this.arranging = '';
	}

	/** Starts arranging a sheet, in a window with room for it, or ends it. */
	arrange(id: string): void {
		this.arranging = this.arranging === id ? '' : id;
		const w = this.win(id);
		if (!w || !this.arranging || w.full || this.narrow) return;
		w.w = Math.max(w.w, Math.min(ROOMY.w, this.width - 8));
		w.h = Math.max(w.h, Math.min(ROOMY.h, this.height - 8));
		w.x = Math.max(0, Math.min(w.x, this.width - w.w - 4));
		w.y = Math.max(0, Math.min(w.y, this.height - w.h - 4));
	}

	/** On a phone the panes lie over the playground, so only one is open at a time. */
	toggle(side: 'left' | 'right'): void {
		this[side] = !this[side];
		if (this.narrow && this[side]) this[side === 'left' ? 'right' : 'left'] = false;
	}

	resized(): void {
		const narrow = innerWidth <= NARROW;
		if (narrow === this.narrow) return;
		this.narrow = narrow;
		this.left = this.right = !narrow;
	}
}
