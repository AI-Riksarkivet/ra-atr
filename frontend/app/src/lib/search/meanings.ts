/** Asks the worker that says what texts are about (`worker-meaning.ts`). */
import type { MeaningModel } from '@ra-atr/reading';
import { overhear } from '#lib/log/note.ts';
import type { MeaningAnswer, MeaningAsk, MeaningFailure, Row } from '../../worker-meaning.ts';

/** How long the model stays in memory after a text, in milliseconds: it comes back in a second or two. */
const REST = 60_000;

/** `stopped`: nobody wants it any more. */
export type NoRow = MeaningFailure | 'stopped';

interface Waiting {
	done: (row: Row | NoRow) => void;
	fetched: (percent: number) => void;
}

class Meanings {
	#worker: Worker | null = null;
	#asks = new Map<number, Waiting>();
	#count = 0;
	#rest: ReturnType<typeof setTimeout> | undefined;

	/**
	 * The row of a text, or why there is none. `fetched`: how much of the model is here, in percent. Before another model
	 * is asked, `stop`.
	 */
	of(
		text: string,
		{ id: model }: MeaningModel,
		fetched: (percent: number) => void = () => {},
	): Promise<Row | NoRow> {
		const id = this.#count++;
		clearTimeout(this.#rest);
		return new Promise((done) => {
			this.#asks.set(id, { done, fetched });
			(this.#worker ??= this.#start()).postMessage({ id, text, model } satisfies MeaningAsk);
		});
	}

	#start(): Worker {
		const worker = overhear(
			new Worker(new URL('../../worker-meaning.ts', import.meta.url), { type: 'module' }),
			'meaning',
		);
		worker.onmessage = ({ data }: MessageEvent<MeaningAnswer>) => {
			if ('percent' in data) this.#asks.get(data.id)?.fetched(data.percent);
			else this.#answer(data.id, data.row);
		};
		// It could not start, or broke: whoever waits is told, and the next ask starts another.
		worker.onerror = ({ message }) => {
			// Nothing is said of a worker whose own script could not be had.
			this.#end(message ? 'broken' : 'away');
		};
		return worker;
	}

	#answer(id: number, row: Row | NoRow): void {
		this.#asks.get(id)?.done(row);
		this.#asks.delete(id);
		if (this.#asks.size > 0) return;
		clearTimeout(this.#rest);
		this.#rest = setTimeout(() => this.stop(), REST);
	}

	#end(why: NoRow): void {
		clearTimeout(this.#rest);
		this.#worker?.terminate();
		this.#worker = null;
		const asks = [...this.#asks.values()];
		this.#asks.clear();
		for (const { done } of asks) done(why);
	}

	/** The model leaves the memory, and a download that is under way ends: what has come of it is kept. */
	stop(): void {
		this.#end('stopped');
	}
}

export const meanings = new Meanings();
