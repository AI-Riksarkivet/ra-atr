/** What is searched for in the text of a scan's pages, and the way from one place to the next. */
import { findsIn, partsOfFind, type Find, type Page, type Range } from '@ra-atr/document';

/** A place where it stands, and on which of the pages. */
export interface FindOn extends Find {
	page: number;
}

export class Search {
	#pages: readonly Page[];
	query = $state('');
	/** Where the person went last. */
	#current = $state.raw<FindOn | null>(null);
	readonly finds: readonly FindOn[] = $derived.by(() =>
		this.#pages.flatMap((page, i) =>
			findsIn(page, this.query.trim()).map((find) => ({ ...find, page: i })),
		),
	);
	/** Which of them that is; -1 for none. */
	readonly at = $derived.by(() => this.finds.findIndex((find) => find === this.#current));

	constructor(pages: readonly Page[], query = '') {
		this.#pages = pages;
		this.query = query;
	}

	/** Goes to the next place, or to the one before: at first to the one nearest from the open page on. */
	step(by: 1 | -1, open: number): FindOn | null {
		const { finds, at } = this;
		if (finds.length === 0) return null;
		const ahead = finds.findIndex(({ page }) => page >= open);
		const behind = finds.findLastIndex(({ page }) => page <= open);
		const first = by > 0 ? Math.max(0, ahead) : behind;
		// Past the last one comes the first, and before the first the last.
		return (this.#current = finds.at((at < 0 ? first : at + by) % finds.length)!);
	}

	/** What is marked in a line, and which of that is of the place where the person is; -1 for none of it. */
	inLine(page: number, line: number): { ranges: Range[]; current: number } {
		const own = this.finds.flatMap((find, i) =>
			find.page === page
				? partsOfFind(find).flatMap((part) => (part.line === line ? { ...part, i } : []))
				: [],
		);
		return {
			ranges: own.map(({ range }) => range),
			current: own.findIndex(({ i }) => i === this.at),
		};
	}

	/** What is marked on a page, line by line: not the word where the person is, which is chosen there. */
	marked(page: number): Find[] {
		return this.finds.flatMap((find, i) => {
			if (find.page !== page) return [];
			const parts = partsOfFind(find);
			return i === this.at ? parts.slice(1) : parts;
		});
	}
}
