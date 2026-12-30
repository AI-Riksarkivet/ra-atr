/** The pages of a TIFF. A worker draws them. */
import { asBlob, type AnyBlob } from '#lib/disk-file.ts';
import { overhear } from '#lib/log/note.ts';
import type { TiffAnswer, TiffAsk } from '../../worker-tiff.ts';
import { PagesError } from './error.ts';
import type { Drawn, Pages, Wanted } from './index.ts';
import { pagesOf } from './tiff/directory.ts';
import { uprightSize } from './tiff/orientation.ts';
import { pageAt } from './tiff/pieces.ts';

class Drawer {
	#worker: Worker | null = null;
	#asks = new Map<number, PromiseWithResolvers<Drawn>>();
	#count = 0;

	/** The page that is described there in the file. */
	draw(file: Blob, at: number, wanted: Wanted): Promise<Drawn> {
		const id = this.#count++;
		const answer = Promise.withResolvers<Drawn>();
		this.#asks.set(id, answer);
		(this.#worker ??= this.#start()).postMessage({ id, file, at, wanted } satisfies TiffAsk);
		return answer.promise;
	}

	#start(): Worker {
		const worker = overhear(
			new Worker(new URL('../../worker-tiff.ts', import.meta.url), { type: 'module' }),
			'TIFF',
		);
		worker.onmessage = ({ data }: MessageEvent<TiffAnswer>) => {
			const ask = this.#asks.get(data.id);
			this.#asks.delete(data.id);
			if ('drawn' in data) ask?.resolve(data.drawn);
			else ask?.reject(new Error(data.error));
		};
		// It could not start, or broke down: the next page gets another one.
		worker.onerror = ({ message }) => {
			worker.terminate();
			this.#worker = null;
			// Without a word it could not be fetched.
			const why = message ? new Error(message) : new PagesError('unreachable', new Blob());
			for (const { reject } of this.#asks.values()) reject(why);
			this.#asks.clear();
		};
		return worker;
	}
}

const drawer = new Drawer();

export async function open(file: AnyBlob): Promise<Pages> {
	const places = await pagesOf(file).catch((cause: unknown) => {
		throw new PagesError('broken', file, { cause });
	});
	/** For the worker, which does not get at the disk of the computer by itself. */
	let whole: Promise<Blob> | undefined;
	return {
		count: places.length,
		draw: async (page, wanted) =>
			drawer.draw(await (whole ??= asBlob(file)), places[page - 1], wanted),
		size: async (page) => uprightSize(await pageAt(file, places[page - 1])),
	};
}
