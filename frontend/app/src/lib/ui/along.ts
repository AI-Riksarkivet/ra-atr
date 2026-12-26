/**
 * A list that goes along with what is being written in it: it glides, where a row that comes would else make it jump. It
 * stays where a person moves it, until they are back with what is written.
 */
import { listAround } from './into-view.ts';

/** In so many milliseconds the list goes about two thirds of its way. */
const PACE = 80;
/** So much is to be free below what is written, in pixels. */
export const ROOM = 64;
/** The same for what the list is further behind than that: what is written is out of view. */
const HASTE = 30;

/** Where a list is after so many milliseconds on its way from one place to another. */
export function glided(from: number, to: number, ms: number): number {
	const way = Math.abs(to - from);
	const near = Math.min(way, ROOM);
	const left = near * Math.exp(-ms / PACE) + (way - near) * Math.exp(-ms / HASTE);
	return left < 0.5 ? to : to - Math.sign(to - from) * left;
}

/** What is written, in a list: how far below the list's top it begins and ends. */
interface Within {
	top: number;
	bottom: number;
	/** How high the list is. */
	height: number;
}

/** How far the list has to go for it. What is higher than the list is seen where it is written, at its end. */
export function wayAlong({ top, bottom, height }: Within): number {
	const below = bottom + ROOM - height;
	return below > 0 ? below : Math.min(0, top);
}

export class Along {
	/** It goes along: nobody has moved it elsewhere. */
	isOn = true;
	/**
	 * The lists that the browser does not move by itself now. It would hold on to the rows in view and move them for what is
	 * written above those, which looks as if a person had done it.
	 */
	readonly #held = new Set<HTMLElement>();
	#list: HTMLElement | null = null;
	/** Where the list is, and where it is to be. */
	#at = 0;
	#to = 0;
	/** The picture that is waited for; 0: none. */
	#frame = 0;
	/** When it was moved last; undefined at the start of a way, whose first picture may take long to come. */
	#since: number | undefined;
	readonly #isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;

	/** `lists`: those that are there already and may turn out to be the one that is moved. */
	constructor(lists: readonly HTMLElement[] = []) {
		for (const list of lists) this.#hold(list);
	}

	/** This is being written, and has grown. */
	to(row: Element): void {
		if (!this.isOn) return;
		const list = listAround(row);
		if (!list) return;
		if (list !== this.#list) [this.#list, this.#at] = [list, list.scrollTop];
		this.#hold(list);
		const end = list.scrollHeight - list.clientHeight;
		this.#to = Math.max(0, Math.min(end, list.scrollTop + wayAlong(within(row, list))));
		if (this.#isStill) this.#put(this.#to);
		else if (!this.#frame) {
			this.#since = undefined;
			this.#frame = requestAnimationFrame(this.#go);
		}
	}

	/** A list has moved, by this or by a person; `row` is what is being written, if anything is. */
	moved(list: HTMLElement, row: Element | null | undefined): void {
		const from = this.#at;
		const { scrollTop, scrollHeight, clientHeight } = list;
		if (Math.abs(scrollTop - from) <= 1) return;
		this.#halt();
		[this.#list, this.#at] = [list, scrollTop];
		if (!row) return;
		const { top, bottom, height } = within(row, list);
		const isSeen = top < height && bottom > 0;
		// A list that grows shorter is moved up by the browser, to its new end.
		const isAtEnd = scrollTop >= scrollHeight - clientHeight - 1;
		// Up is away from it, by however little: a wheel goes in small steps. But it is back to what lay above the list.
		const wasAbove = bottom + scrollTop - from <= 0;
		this.isOn = isSeen && (isAtEnd || scrollTop > from || wasAbove);
		if (!this.isOn) this.#release();
	}

	/** No more is written: stay where the list is. */
	end(): void {
		this.#halt();
		this.#release();
	}

	#halt(): void {
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
	}

	#hold(list: HTMLElement): void {
		this.#held.add(list);
		list.style.overflowAnchor = 'none';
	}

	#release(): void {
		for (const { style } of this.#held) style.overflowAnchor = '';
	}

	readonly #go = (now: number): void => {
		this.#put(glided(this.#at, this.#to, now - (this.#since ?? now)));
		this.#since = now;
		this.#frame = this.#at === this.#to ? 0 : requestAnimationFrame(this.#go);
	};

	#put(at: number): void {
		this.#at = at;
		this.#list!.scrollTop = Math.round(at);
	}
}

function within(row: Element, list: Element): Within {
	const [{ top, bottom }, frame] = [row, list].map((part) => part.getBoundingClientRect());
	const margin = parseFloat(getComputedStyle(row).scrollMarginTop);
	return { top: top - margin - frame.top, bottom: bottom - frame.top, height: list.clientHeight };
}
