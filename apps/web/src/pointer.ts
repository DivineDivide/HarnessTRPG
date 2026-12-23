const MOVED = 5;
const HOLD_MS = 300;

/**
 * Follows one pointer from its press until it lifts. `move` starts once it has really moved;
 * with `hold`, a finger must rest first, so that a quick swipe still scrolls the list.
 */
export function follow(
	start: PointerEvent,
	on: {
		move: (e: PointerEvent, dx: number, dy: number) => void;
		up?: () => void;
		end?: () => void;
	},
	hold = false
): void {
	const { clientX: x, clientY: y, pointerId } = start;
	let ready = !hold;
	let moving = false;
	const timer = hold ? setTimeout(() => (ready = true), HOLD_MS) : undefined;
	const move = (e: PointerEvent) => {
		if (e.pointerId !== pointerId) return;
		if (!moving && Math.hypot(e.clientX - x, e.clientY - y) < MOVED) return;
		if (!ready) return stop();
		moving = true;
		on.move(e, e.clientX - x, e.clientY - y);
	};
	const up = (e: PointerEvent) => {
		if (e.pointerId !== pointerId) return;
		if (moving && e.type === 'pointerup') on.up?.();
		stop();
	};
	// Once a finger drags a thing, the browser must not take the gesture back to scroll.
	const touch = (e: TouchEvent) => ready && e.preventDefault();
	const stop = () => {
		clearTimeout(timer);
		removeEventListener('pointermove', move);
		removeEventListener('pointerup', up);
		removeEventListener('pointercancel', up);
		removeEventListener('touchmove', touch);
		on.end?.();
	};
	addEventListener('pointermove', move);
	addEventListener('pointerup', up);
	addEventListener('pointercancel', up);
	if (hold) addEventListener('touchmove', touch, { passive: false });
}
