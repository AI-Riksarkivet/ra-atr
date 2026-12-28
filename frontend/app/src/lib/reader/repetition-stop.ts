/**
 * Stops a block that has begun to repeat itself: NVIDIA's `RepetitionStopProcessor` for Nemotron Parse, as the model's
 * own server runs it (`logitsprocs/repetition_stop.py` of Gabriel/diffu-nemotron-parse-htr at a9ad658, OpenMDW-1.1).
 * ra-atr's own file.
 *
 * The block's last 110 tokens are looked at before each new one. When one token was written more than ten times in a
 * row, or when they begin with more than ten copies of a phrase of two to five, the next token has to be a corner:
 * the block closes. It is not stopped a second time before its class is written.
 */

/** The tokens that a block's marks are written with, and a table's. */
export interface Marks {
	/** `<x_...>`: a corner begins. */
	corners: readonly number[];
	/** `<class_...>`: the block has ended. */
	classes: ReadonlySet<number>;
	/** `\begin{tabular`: what a table begins with. */
	table: readonly number[];
	/** Those with a `&` in them: so many cells of a table have ended. */
	cells: ReadonlyMap<number, number>;
	/** Those with a `\\` in them: a row of a table has. */
	rows: ReadonlySet<number>;
}

const LONGEST_PHRASE = 5;

export class RepetitionStop {
	readonly #copies: number;
	/** Where the block being written begins, and how far `ids` were looked through for its end. */
	#from = 0;
	#seen = 0;
	#stopped = false;

	/** `limit`: how many times in a row are still allowed. */
	constructor(
		limit: number,
		readonly marks: Pick<Marks, 'corners' | 'classes'>,
	) {
		this.#copies = limit + 1;
	}

	/** Whether the next token has to be a corner. To be asked once before every token, with all those before it. */
	due(ids: readonly number[]): boolean {
		for (; this.#seen < ids.length; this.#seen++) {
			if (!this.marks.classes.has(ids[this.#seen]!)) continue;
			this.#from = this.#seen + 1;
			this.#stopped = false;
		}
		if (this.#stopped) return false;
		const from = Math.max(this.#from, ids.length - 2 * LONGEST_PHRASE * this.#copies);
		// One token: it was not repeated so often before, or the block would have been stopped then.
		this.#stopped = this.#repeats(ids, ids.length - this.#copies, 1, from);
		for (let size = 2; size <= LONGEST_PHRASE && !this.#stopped; size++)
			this.#stopped = this.#repeats(ids, from, size, from);
		return this.#stopped;
	}

	/** Whether so many copies of a phrase of `size` tokens stand from `start`, which is not before `from`. */
	#repeats(ids: readonly number[], start: number, size: number, from: number): boolean {
		const end = start + size * this.#copies;
		if (start < from || end > ids.length) return false;
		for (let i = start + size; i < end; i++) if (ids[i] !== ids[i - size]) return false;
		return true;
	}
}
