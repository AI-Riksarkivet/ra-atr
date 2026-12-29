/** Asks the worker that looks for names in a text (`worker-tagger.ts`). */
import type { Suggestion, Wanted } from '@ra-atr/reading';
import { overhear } from '#lib/log/note.ts';
import type { TaggerAnswer, TaggerAsk, TaggerFailure } from '../../worker-tagger.ts';

/** How long the model stays in memory after a page, in milliseconds: it comes back in a second. */
const REST = 60_000;

interface Waiting {
	done: (found: readonly Suggestion[] | TaggerFailure) => void;
	fetched: (percent: number) => void;
}

class Tagger {
	#worker: Worker | null = null;
	#asks = new Map<number, Waiting>();
	#count = 0;
	#rest: ReturnType<typeof setTimeout> | undefined;

	/**
	 * The names of the wanted kinds in these lines of a page, or why there are none. `fetched`: how much of the model is here,
	 * in percent.
	 */
	find(
		lines: readonly string[],
		wanted: readonly Wanted[],
		fetched: (percent: number) => void,
	): Promise<readonly Suggestion[] | TaggerFailure> {
		const id = this.#count++;
		clearTimeout(this.#rest);
		return new Promise((done) => {
			this.#asks.set(id, { done, fetched });
			(this.#worker ??= this.#start()).postMessage({ id, lines, wanted } satisfies TaggerAsk);
		});
	}

	#start(): Worker {
		const worker = overhear(
			new Worker(new URL('../../worker-tagger.ts', import.meta.url), { type: 'module' }),
			'tagger',
		);
		worker.onmessage = ({ data }: MessageEvent<TaggerAnswer>) => {
			if ('percent' in data) this.#asks.get(data.id)?.fetched(data.percent);
			else this.#answer(data.id, data.found);
		};
		// It could not start, or broke: whoever waits is told, and the next ask starts another.
		worker.onerror = ({ message }) => {
			this.#stop();
			// Nothing is said of a worker whose own script could not be had.
			for (const id of this.#asks.keys()) this.#answer(id, message ? 'broken' : 'away');
		};
		return worker;
	}

	#answer(id: number, found: readonly Suggestion[] | TaggerFailure): void {
		this.#asks.get(id)?.done(found);
		this.#asks.delete(id);
		if (this.#asks.size > 0) return;
		clearTimeout(this.#rest);
		this.#rest = setTimeout(() => this.#stop(), REST);
	}

	#stop(): void {
		this.#worker?.terminate();
		this.#worker = null;
	}
}

export const tagger = new Tagger();
