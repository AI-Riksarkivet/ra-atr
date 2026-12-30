/**
 * Pages that get another place glide there, so that one sees where they went: sorted, filtered, or with a column opened
 * beside them. Only what is in view moves, and only by its `transform`: a volume can have a thousand.
 */
import { untrack } from 'svelte';
import { isLessMotion } from './less-motion.ts';

const DURATION = 240;
const EASING = 'cubic-bezier(0.3, 0, 0.1, 1)';

const sizeOfWindow = (): string => `${innerWidth} ${innerHeight}`;

export class Glide {
	/** Where each that is in view was, by its `data-glides`; null while nothing changes. */
	#before: ReadonlyMap<string, DOMRect> | null = null;
	readonly #under = new WeakMap<Element, Animation>();
	#window = '';

	/** `view`: what they are scrolled in. */
	constructor(readonly view: () => Element | null | undefined) {}

	/**
	 * Round everything that says where they are, in its `$derived`: `next` is given back as it is. That is worked out just
	 * before the page is changed for it. An effect would come too late: by then the lists have their new order.
	 */
	readonly to = <T>(next: T): T => {
		untrack(() => this.#begin());
		return next;
	};

	#begin(): void {
		const view = this.view();
		if (this.#before || !view || isLessMotion()) return;
		// Whoever pulls at the window has the pages under their hand.
		const isPulled = this.#window !== '' && this.#window !== sizeOfWindow();
		this.#window = sizeOfWindow();
		if (isPulled) return;
		this.#before = new Map(this.#inView(view).map(({ id, box }) => [id, box]));
		void this.#go();
	}

	#inView(view: Element): { id: string; one: HTMLElement; box: DOMRect }[] {
		const { top, bottom } = view.getBoundingClientRect();
		return [...view.querySelectorAll<HTMLElement>('[data-glides]')]
			.map((one) => ({ id: one.dataset.glides!, one, box: one.getBoundingClientRect() }))
			.filter(({ box }) => box.bottom > top && box.top < bottom);
	}

	async #go(): Promise<void> {
		// The page is changed after the first of them, and the list scrolled after the second.
		await Promise.resolve();
		await Promise.resolve();
		await Promise.resolve();
		const [before, view] = [this.#before!, this.view()];
		this.#before = null;
		if (!view) return;
		// Those that are still on their way: `before` says how far they have come.
		for (const one of view.querySelectorAll('[data-glides]')) this.#under.get(one)?.cancel();
		for (const { id, one, box } of this.#inView(view)) {
			const from = before.get(id);
			if (!from) {
				one.animate([{ opacity: 0 }, {}], { duration: DURATION, easing: 'ease-out' });
				continue;
			}
			const [x, y] = [from.left - box.left, from.top - box.top];
			if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
			this.#under.set(
				one,
				one.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
					duration: DURATION,
					easing: EASING,
				}),
			);
		}
	}
}
