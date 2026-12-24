import type { Kind } from '../worker/tree';
import { phrases } from '../worker/say';

export const KIND_LABEL: Record<Kind, string> = phrases({
	room: 'Room',
	scene: 'Scene',
	character: 'Character',
	move: 'Move',
	backpack: 'Backpack',
	item: 'Item',
	note: 'Note'
});

export const PATHS = {
	room: 'M4 21V9l8-6 8 6v12zM10 21v-6h4v6',
	scene: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M16 7.500v3M14.500 9h3',
	character: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c0-5 3.500-7.500 8-7.500s8 2.500 8 7.500',
	move: 'M4 4h16v16H4zM8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01',
	backpack: 'M6 21V10a6 6 0 0 1 12 0v11zM9.500 4.500V3h5v1.500M6 15h12M10 15v2.500h4V15',
	item: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
	note: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
	clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3.500 2.500',
	button: 'M3 7h18v10H3zM8 12h8',
	fold: 'M8 4l9 8-9 8',
	down: 'M5 9l7 7 7-7',
	pane: 'M3 5h18v14H3zM9 5v14',
	fill: 'M5 5h14v14H5z',
	unfill: 'M4 9h11v11H4zM9 9V4h11v11h-5',
	close: 'M5 5l14 14M19 5L5 19',
	check: 'M4 12l6 6L20 6',
	plus: 'M12 5v14M5 12h14',
	minus: 'M5 12h14',
	bin: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
	arrange: 'M3 3h8v8H3zM14 3h7v5h-7zM14 11h7v10h-7zM3 14h8v7H3z',
	front: 'M5 3h14M12 21V8M6 14l6-6 6 6',
	forward: 'M12 20V5M6 11l6-6 6 6',
	backward: 'M12 4v15M6 13l6 6 6-6',
	behind: 'M5 21h14M12 3v13M6 10l6 6 6-6',
	grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
	bind: 'M10 7H7a5 5 0 0 0 0 10h3M14 7h3a5 5 0 0 1 0 10h-3M8.500 12h7',
	unbind: 'M10 7H7a5 5 0 0 0 0 10h3M14 7h3a5 5 0 0 1 0 10h-3M15 4L9 20',
	letter: 'M5 8V5h14v3M12 5v14M9 19h6',
	copy: 'M8 8h12v12H8zM4 16V4h12',
	paste: 'M6 5h12v16H6zM9 3h6v4H9z',
	fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
	back: 'M20 12H4M11 5l-7 7 7 7',
	swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
	mark: 'M2 7V2h5M17 2h5v5M22 17v5h-5M7 22H2v-5',
	hidden: 'M3 12c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7M4 20L20 4',
	file: 'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5',
	undo: 'M4 9h10a5.500 5.500 0 0 1 0 11H8M8 5L4 9l4 4',
	redo: 'M20 9H10a5.500 5.500 0 0 0 0 11h6M16 5l4 4-4 4',
	keys: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10'
};
export type IconName = keyof typeof PATHS;
