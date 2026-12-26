/** Draws pages of TIFF files (`lib/paged-files/tiff/`). */
import { watchPromises } from './lib/log/faults.ts';
import type { Drawn, Wanted } from './lib/paged-files/index.ts';
import { drawPage } from './lib/paged-files/tiff/draw.ts';

export interface TiffAsk {
	id: number;
	file: Blob;
	/** Where the page is described in the file. */
	at: number;
	wanted: Wanted;
}

export type TiffAnswer = { id: number } & ({ drawn: Drawn } | { error: string });

watchPromises();

self.onmessage = async ({ data: { id, file, at, wanted } }: MessageEvent<TiffAsk>) => {
	const answer = (with_: TiffAnswer) => self.postMessage(with_);
	try {
		answer({ id, drawn: await drawPage(file, at, wanted) });
	} catch (error) {
		answer({ id, error: (error as Error).message });
	}
};
