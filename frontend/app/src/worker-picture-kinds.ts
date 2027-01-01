/** Looks at pictures cut out of pages, one at a time, and says what each shows (`pictureKindIn`). */
import * as ort from 'onnxruntime-web/wasm';
import { PICTURE_KINDS_FILES, pictureFeed, pictureKindIn } from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';
import { downloadAndCacheModel } from './lib/model-cache.ts';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build.ts';
import { pixelsOf } from './lib/scans/pixels-of.ts';
import { threadsFor } from './lib/threads.ts';
import type { PictureAnswer, PictureAsk } from './lib/workspace/picture-look.svelte.ts';

watchPromises();

ort.env.wasm.numThreads = threadsFor(1 / 4, 4);
ort.env.wasm.wasmPaths = ortFiles(
	new URL(__ORT_BASE__, self.location.origin).href,
	FOR_THE_PROCESSOR,
);

/** The kind of block; null where it is not sure. */
const answer = (with_: PictureAnswer<string | null>): void => self.postMessage(with_);

const network = downloadAndCacheModel(PICTURE_KINDS_FILES.model, 'picture kinds', ({ percent }) =>
	answer({ percent }),
).then((bytes) => ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }));
network.catch((error) => {
	note('warning', 'picture.kinds', 'What pictures show could not be looked at', { error });
	answer({ failed: true });
});

async function look(loaded: ort.InferenceSession, picture: Blob): Promise<string | null> {
	const { data, dims } = pictureFeed(await pixelsOf(picture));
	const { kinds } = await loaded.run({ pixel_values: new ort.Tensor('float32', data, dims) });
	return pictureKindIn(kinds!.data as Float32Array);
}

/** One picture at a time. */
let last: Promise<void> = Promise.resolve();

self.onmessage = ({ data: { id, picture } }: MessageEvent<PictureAsk & { picture: Blob }>) => {
	last = last.then(async () => {
		const loaded = await network.catch(() => null);
		if (!loaded) return;
		const said = await look(loaded, picture).catch((error: unknown) => {
			note('warning', 'picture.kinds', 'A picture could not be looked at', { error });
			return null;
		});
		answer({ id, said });
	});
};
