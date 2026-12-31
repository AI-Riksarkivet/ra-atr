/** Says how much of a page has writing that its reading passed over: a tenth of a second, and more for the picture. */
import type { Rect } from '@ra-atr/document';
import { grayOf, passedOver } from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';

export interface PassedOverAsk {
	picture: Blob;
	/** Where the words are that were read, in pixels of the picture. */
	words: Rect[];
}
/** The share of its height; null where that cannot be told. */
export type PassedOverAnswer = number | null;

watchPromises();

self.addEventListener('message', async ({ data }: MessageEvent<PassedOverAsk>) => {
	const share = await grayOf(data.picture)
		.then((page) => passedOver(page, data.words))
		.catch(() => null);
	postMessage(share satisfies PassedOverAnswer);
});
