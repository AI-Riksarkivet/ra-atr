/** Says whether the boxes that a model gave for a page lie beside its writing; null where the picture cannot be read. */
import { type Given, grayOf, isAstray } from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';

export interface AstrayAsk {
	picture: Blob;
	/** Their rectangles in pixels of the picture. */
	boxes: Given[];
}
export type AstrayAnswer = boolean | null;

watchPromises();

self.addEventListener('message', async ({ data }: MessageEvent<AstrayAsk>) => {
	const answer = await grayOf(data.picture)
		.then((page) => isAstray(page, data.boxes))
		.catch(() => null);
	postMessage(answer satisfies AstrayAnswer);
});
