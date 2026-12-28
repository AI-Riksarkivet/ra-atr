/**
 * What a step of the tour is about, on the page. Other components have drawn it, and draw it anew: it is looked for
 * again whenever something comes or goes.
 */

const FRAME = { outline: '2px solid var(--primary)', 'outline-offset': '3px' } as const;

/** By this name the box finds what it stands by (CSS anchor positioning), and goes along with it. */
const NAME = '--tour';

/** Whether this browser can place it so: Chrome and Edge since version 129, Firefox since 147, Safari since 26. */
const canPlace = (): boolean => CSS.supports('position-area', 'bottom');

/** Draw the eye to it, once. */
function call(element: HTMLElement): void {
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	element.animate([{ outlineOffset: '16px', outlineColor: 'transparent' }, {}], {
		duration: 260,
		easing: 'ease-out',
	});
}

/** The element that a selector finds, with a style of its own for as long as it is that one. */
class Kept {
	element: HTMLElement | null = null;
	readonly #selector: string | undefined;
	readonly #style: Readonly<Record<string, string>>;

	constructor(selector: string | undefined, style: Readonly<Record<string, string>>) {
		this.#selector = selector;
		this.#style = style;
	}

	/** Look for it again, and say whether it is another one than before. */
	look(): boolean {
		const now =
			this.#selector === undefined ? null : document.querySelector<HTMLElement>(this.#selector);
		if (now === this.element) return false;
		this.leave();
		this.element = now;
		for (const [name, value] of Object.entries(this.#style)) now?.style.setProperty(name, value);
		return true;
	}

	leave(): void {
		for (const name of Object.keys(this.#style)) this.element?.style.removeProperty(name);
		this.element = null;
	}
}

export interface Place {
	/** Finds what the step is about: it gets a frame. */
	about?: string;
	/** Finds what the box is to stand under. */
	at: string;
	/** As wide as that has to be, in pixels, for the box not to cover what it says. */
	least?: number;
}

/** Point it out for as long as the step lasts. `onplaced` is told whether the box can stand there. Returns what ends it. */
export function pointOut(
	{ about, at, least = 0 }: Place,
	onplaced: (isPlaced: boolean) => void,
): () => void {
	const framed = new Kept(about, FRAME);
	const place = new Kept(canPlace() ? at : undefined, { 'anchor-name': NAME });
	const widths = new ResizeObserver(([entry]) => onplaced(entry!.contentRect.width >= least));

	const look = (): void => {
		if (framed.look() && framed.element) call(framed.element);
		if (!place.look()) return;
		widths.disconnect();
		// Told before the next picture is drawn.
		if (place.element) widths.observe(place.element);
		else onplaced(false);
	};
	look();
	const changes = new MutationObserver(look);
	changes.observe(document.body, { childList: true, subtree: true });
	return () => {
		changes.disconnect();
		widths.disconnect();
		framed.leave();
		place.leave();
	};
}
