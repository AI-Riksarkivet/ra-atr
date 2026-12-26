/** How far a list has to go for what lies between `from` and `to` to be between `start` and `end`. */
export function wayTo(from: number, to: number, start: number, end: number): number {
	// There is nothing else in view already.
	if (from <= start && to >= end) return 0;
	if (from < start || to - from > end - start) return from - start;
	return Math.max(0, to - end);
}

const scrolls = (overflow: string): boolean => overflow === 'auto' || overflow === 'scroll';

/** The list that an element is in and that can be moved up and down now. */
export function listAround(element: Element): HTMLElement | null {
	for (let list = element.parentElement; list; list = list.parentElement)
		if (scrolls(getComputedStyle(list).overflowY) && list.scrollHeight > list.clientHeight)
			return list;
	return null;
}

/**
 * Bring an element into view in the lists that it is in, as `scrollIntoView` does, `scroll-margin` included. In Chrome
 * that one also moves the place that the Tab key goes on from: away from the button that a person has just pressed.
 * `center` is the middle for what is out of view, and leaves the list as it is for what is not.
 */
export function bringIntoView(
	element: Element,
	to: 'nearest' | 'start' | 'center' = 'nearest',
): void {
	const style = getComputedStyle(element);
	const margin = (side: 'Top' | 'Right' | 'Bottom' | 'Left'): number =>
		parseFloat(style[`scrollMargin${side}`]);
	for (let list = element.parentElement; list; list = list.parentElement) {
		const { overflowX, overflowY } = getComputedStyle(list);
		const wide = scrolls(overflowX) && list.scrollWidth > list.clientWidth;
		const high = scrolls(overflowY) && list.scrollHeight > list.clientHeight;
		if (!wide && !high) continue;
		const box = element.getBoundingClientRect();
		const [left, top] = [box.left - margin('Left'), box.top - margin('Top')];
		const [right, bottom] = [box.right + margin('Right'), box.bottom + margin('Bottom')];
		const frame = list.getBoundingClientRect();
		if (wide) list.scrollLeft += wayTo(left, right, frame.left, frame.right);
		if (!high) continue;
		const way = wayTo(top, bottom, frame.top, frame.bottom);
		if (to === 'start') list.scrollTop += top - frame.top;
		else if (to === 'center' && way !== 0)
			list.scrollTop += (top + bottom - frame.top - frame.bottom) / 2;
		else list.scrollTop += way;
		return;
	}
}
