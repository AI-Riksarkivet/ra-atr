/** Whether the boxes of a page that a model on a server has read lie beside its writing. */
import type { Given } from '@ra-atr/reading';
import { overhear } from '#lib/log/note.ts';
import type { AstrayAnswer, AstrayAsk } from '../../worker-astray.ts';

export function areAstray(picture: Blob, boxes: Given[]): Promise<boolean> {
	if (boxes.length === 0) return Promise.resolve(false);
	const worker = overhear(
		new Worker(new URL('../../worker-astray.ts', import.meta.url), { type: 'module' }),
		'astray',
	);
	return new Promise<boolean>((resolve) => {
		worker.addEventListener('message', ({ data }: MessageEvent<AstrayAnswer>) => resolve(data === true));
		// The text is good all the same.
		worker.addEventListener('error', () => resolve(false));
		worker.postMessage({ picture, boxes } satisfies AstrayAsk);
	}).finally(() => worker.terminate());
}
