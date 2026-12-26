/** Asks the worker that looks at scans (`worker-page-finder.ts`) which pages one shows. */
import type { Finding } from '@ra-atr/reading';
import { overhear } from '#lib/log/note.ts';
import type { FinderAnswer, FinderAsk } from '../../worker-page-finder.ts';

class PageFinder {
	#worker: Worker | null = null;
	#asks = new Map<number, (finding: Finding | null) => void>();
	#count = 0;

	/** What a picture of the scan shows, small or whole; null when the networks cannot be had or cannot read it. */
	find(picture: Blob): Promise<Finding | null> {
		const id = this.#count++;
		return new Promise((resolve) => {
			this.#asks.set(id, resolve);
			(this.#worker ??= this.#start()).postMessage({ id, picture } satisfies FinderAsk);
		});
	}

	#start(): Worker {
		const worker = overhear(
			new Worker(new URL('../../worker-page-finder.ts', import.meta.url), { type: 'module' }),
			'page finder',
		);
		const answer = (id: number, finding: Finding | null) => {
			this.#asks.get(id)?.(finding);
			this.#asks.delete(id);
		};
		worker.onmessage = ({ data: { id, finding } }: MessageEvent<FinderAnswer>) =>
			answer(id, finding ?? null);
		// It could not start, or broke: whoever waits is told, and the next ask starts another.
		worker.onerror = () => {
			worker.terminate();
			this.#worker = null;
			for (const id of this.#asks.keys()) answer(id, null);
		};
		return worker;
	}
}

export const pageFinder = new PageFinder();
