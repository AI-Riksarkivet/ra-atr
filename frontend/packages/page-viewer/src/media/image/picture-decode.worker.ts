/// <reference lib="webworker" />
import { answerTo } from './picture-decode.job.ts';
import type { PictureJob } from './picture-decode.ts';

/** The picture decoder's worker (`PictureDecoder`): a still's bytes in, its bitmap out, moved to the asking thread. */
self.onmessage = async ({ data }: MessageEvent<{ id: number; job: PictureJob }>) => {
	const answer = await answerTo(data.id, data.job);
	(self as unknown as DedicatedWorkerGlobalScope).postMessage(
		answer,
		answer.bitmap ? [answer.bitmap] : [],
	);
};
