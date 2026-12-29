/** Asks the worker that looks for names in a text (`worker-tagger.ts`). */
import type { Suggestion } from '@ra-atr/reading';
import { overhear } from '#lib/log/note.ts';
import type { TaggerAnswer, TaggerAsk } from '../../worker-tagger.ts';

/** How long the model stays in memory after a page, in milliseconds: it comes back in a second. */
const REST = 60_000;

interface Waiting {
	done: (found: readonly Suggestion[] | null) => void;
	fetched: (percent: number) => void;
}

class Tagger {
	#worker: Worker | null = null;
	#asks = new Map<number, Waiting>();
	#count = 0;
	#rest: ReturnType<typeof setTimeout> | undefined;

	/**
	 * The names in these lines of a page; null when the model cannot be had, or fails. `fetched`: how much of the model is
	 * here, in percent.
	 */
	find(
		lines: readonly string[],
		fetched: (percent: number) => void,
	): Promise<readonly Suggestion[] | null> {
		const id = this.#count++;
		clearTimeout(this.#rest);
		return new Promise((done) => {
			this.#asks.set(id, { done, fetched });
			(this.#worker ??= this.#start()).postMessage({ id, lines } satisfies TaggerAsk);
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
		worker.onerror = () => {
			this.#stop();
			for (const id of this.#asks.keys()) this.#answer(id, null);
		};
		return worker;
	}

	#answer(id: number, found: readonly Suggestion[] | null): void {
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
