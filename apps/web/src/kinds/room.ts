// How much height something has where it stands: in its box on a sheet, or in its window.

/** What scrolls around it. */
export function boxAround(el: HTMLElement): HTMLElement | null {
	let box = el.parentElement;
	while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
	return box;
}

export const zoomOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1;

/** What is left of the box from the top of `first` on, with `under` kept below, whatever the zoom. */
export function roomBelow(box: HTMLElement, el: HTMLElement, under: number, first: Element = el) {
	const top = first.getBoundingClientRect().top - box.getBoundingClientRect().top;
	const above = top / zoomOf(el) + box.scrollTop;
	return box.clientHeight - above - under - parseFloat(getComputedStyle(box).paddingBottom) - 4;
}
