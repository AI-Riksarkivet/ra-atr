/**
 * Where brush masks lie in the mask atlas (`docs/design/renderer.md` §2.4, Masks): pages of {@link PAGE_TEXELS}²
 * texels at one byte a texel, layers of one texture array, each mask a rectangle of a page.
 *
 * - **Packing** is by shelves, next fit: a mask goes on the page's open shelf when it fits there, else on a new shelf
 *   below it, else on a new page. A shelf is as tall as the first mask put on it. A mask's slot is exactly its size:
 *   the drawing clamps its reads half a texel inside the slot, so no gutter is needed between neighbours.
 * - **A mask larger than a page** is drawn smaller, at the least whole-number scale that fits it (`maskScale`): any
 *   pixel of it covered marks the texel it falls in.
 * - **Uploads by page.** A batch of masks is uploaded as at most two rectangles a page (`PageRect`): the rest of the
 *   shelf that was open when the batch began, and the shelves the batch opened below it, so a batch never writes over a
 *   mask uploaded before it and a new page is one upload.
 * - **Released whole.** A page is given back when no mask is left on it, or for the memory budget, chosen by
 *   {@link pageToRelease}: never single masks.
 */

/** A page's side in texels. */
export const PAGE_TEXELS = 2048;

/** A page's bytes: one byte (`r8unorm`) a texel. */
export const PAGE_BYTES = PAGE_TEXELS * PAGE_TEXELS;

/**
 * The memory the mask pages may hold before one is released for another: 256 MiB, 64 pages, 256 million texels. It sits
 * within what a labeling tab holds beside its picture and its shapes on a desktop GPU, so pages are released only on
 * items whose masks are unusually large or many.
 */
export const MASK_BYTES_BUDGET = 256 * 1024 * 1024;

/** The least whole-number scale a mask of `width` × `height` pixels is drawn at to fit a page. */
export function maskScale(width: number, height: number): number {
	return Math.max(1, Math.ceil(Math.max(width, height) / PAGE_TEXELS));
}

/** A mask's place in the atlas: its page, and its rectangle of texels there. */
export interface Slot {
	page: number;
	x: number;
	y: number;
	width: number;
	height: number;
}

/** A rectangle of one page uploaded at once, and the batch's masks inside it (indices into the batch). */
export interface PageRect {
	page: number;
	x: number;
	y: number;
	width: number;
	height: number;
	masks: number[];
}

/** A page being filled: its open shelf and how far along it the masks reach. */
interface Shelves {
	shelfY: number;
	shelfHeight: number;
	x: number;
}

/** The shelves of the pages in use, by page; a page not in use is null, or a hole where a page past the last was made
 *  after the last ones were given back (`release`). */
export class MaskPages {
	#pages: (Shelves | null)[] = [];
	/** The page masks are put on now, or -1. */
	#current = -1;

	/** How many layers the atlas needs: one past the highest page in use. */
	get layers(): number {
		return this.#pages.length;
	}

	/** The pages in use. */
	inUse(): number[] {
		const pages: number[] = [];
		this.#pages.forEach((page, i) => page != null && pages.push(i));
		return pages;
	}

	/**
	 * Place a batch of masks of the drawn sizes given, each on the page being filled or a new one, and the rectangles
	 * that upload them. `newPage` names the page a new one is made at (a page no longer in use, or one past the last),
	 * given the pages this batch has put masks on, which it may not take.
	 */
	pack(
		sizes: readonly { width: number; height: number }[],
		newPage: (filling: ReadonlySet<number>) => number,
	): { slots: Slot[]; rects: PageRect[] } {
		const slots: Slot[] = [];
		const filling = new Set<number>();
		// The shelf open when the batch began shares its rows with masks uploaded before: the batch's masks on it are one
		// rectangle starting at the first of them. Every shelf the batch opens is the batch's alone, its full width.
		const current = this.#current >= 0 ? this.#pages[this.#current]! : null;
		const before = current && current.x > 0 ? { page: this.#current, y: current.shelfY } : null;
		const onShelf = new Map<number, PageRect>();
		const below = new Map<number, PageRect>();
		sizes.forEach(({ width, height }, k) => {
			let page = this.#current >= 0 ? this.#pages[this.#current]! : null;
			if (page !== null && !(page.x + width <= PAGE_TEXELS && height <= page.shelfHeight)) {
				if (page.shelfY + page.shelfHeight + height <= PAGE_TEXELS) {
					page.shelfY += page.shelfHeight;
					page.shelfHeight = height;
					page.x = 0;
				} else page = null;
			}
			if (page === null) {
				this.#current = newPage(filling);
				page = { shelfY: 0, shelfHeight: height, x: 0 };
				this.#pages[this.#current] = page;
			}
			const at = this.#current;
			const slot = { page: at, x: page.x, y: page.shelfY, width, height };
			page.x += width;
			slots.push(slot);
			filling.add(at);
			if (before !== null && before.page === at && before.y === slot.y) {
				const rect = onShelf.get(at) ?? {
					page: at,
					x: slot.x,
					y: slot.y,
					width: 0,
					height: 0,
					masks: [],
				};
				rect.width = slot.x + width - rect.x;
				rect.height = page.shelfHeight;
				rect.masks.push(k);
				onShelf.set(at, rect);
			} else {
				const rect = below.get(at) ?? {
					page: at,
					x: 0,
					y: slot.y,
					width: PAGE_TEXELS,
					height: 0,
					masks: [],
				};
				rect.height = page.shelfY + page.shelfHeight - rect.y;
				rect.masks.push(k);
				below.set(at, rect);
			}
		});
		return { slots, rects: [...onShelf.values(), ...below.values()] };
	}

	/** Give page `page` back: none of its masks is drawn any more, and the next new page may be made there. */
	release(page: number): void {
		if (this.#pages[page] == null) return;
		this.#pages[page] = null;
		if (this.#current === page) this.#current = -1;
		while (this.#pages.length > 0 && this.#pages[this.#pages.length - 1] == null) this.#pages.pop();
	}

	/** Every page given back. */
	clear(): void {
		this.#pages = [];
		this.#current = -1;
	}

	/** The first page not in use: one given back, or one past the last. */
	firstFree(taken: ReadonlySet<number> = new Set()): number {
		let page = 0;
		while (page < this.#pages.length && (this.#pages[page] != null || taken.has(page))) page += 1;
		return page;
	}
}

/** What the release plan knows of a page in use. */
export interface PageUse {
	page: number;
	/** Whether a mask on it is within the view's keep band: then it is kept. */
	inBand: boolean;
	/** Whether a mask on it is still being decoded: then it is kept, so the decode's upload lands where it was put. */
	busy: boolean;
	/** When a mask on it was last within the keep band (a count that only grows). */
	seen: number;
}

/** The page to release for a new one: of those with no mask in the keep band and none being decoded, the one least
 *  recently within it; null when every page must be kept, and the atlas grows past the budget instead. */
export function pageToRelease(pages: readonly PageUse[]): number | null {
	let chosen: PageUse | null = null;
	for (const use of pages) {
		if (use.inBand || use.busy) continue;
		if (chosen === null || use.seen < chosen.seen) chosen = use;
	}
	return chosen?.page ?? null;
}
