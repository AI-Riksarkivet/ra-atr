/** Makes the page that is read next ready for the model, while the reader's own worker is busy with this one. */
import { watchPromises } from './lib/log/faults.ts';
import { prepare, type Prepared } from './lib/reader/prepare.ts';

export interface PrepareAsk {
	id: number;
	image: Blob;
	maxSide: number;
}
/** `prepared` is missing where it went wrong: the reader tries by itself then, and says why. */
export interface PrepareAnswer {
	id: number;
	prepared?: Prepared | undefined;
}

watchPromises();

self.addEventListener('message', async ({ data }: MessageEvent<PrepareAsk>) => {
	const { id, image, maxSide } = data;
	const prepared = await prepare(image, maxSide).catch(() => undefined);
	const answer: PrepareAnswer = { id, prepared };
	postMessage(answer, { transfer: prepared ? [prepared.page.pixelValues.buffer] : [] });
});
