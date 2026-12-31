/**
 * Swemotron-HTR now and then leaves out a part of a page, and is as sure of the rest as ever. Shown the same page
 * smaller, it mostly reads all of it. So a page on which writing was passed over is read a second time, and that answer
 * is taken where it has the text of the first and more.
 *
 * The limits are those with which the archive's pages were read: of a hundred pages three
 * to four are read again, and few of these gain something.
 */
import type { Rect } from '@ra-atr/document';
import { overhear } from '#lib/log/note.ts';
import type { PassedOverAnswer, PassedOverAsk } from '../../worker-passed-over.ts';
import type { PageReport, ReadResult } from './types.ts';

export type Answer = Pick<ReadResult, 'finish' | 'logProbs' | 'words'>;
type Seen = Answer & { page: Pick<PageReport, 'width' | 'height' | 'readWidth' | 'contentSize'> };

/** From this share of the page's height with writing but no word it is read again, */
const LEAST = 0.05;
/** if the model was so sure at least: a less sure answer is mostly of a back with the front shining through. */
const SURE = -0.6;
/** The size for that, as a share of the one at which the model saw it. All pages read so would have more errors. */
const SMALLER = 0.75;
/** The second answer is taken if it is so sure, and at most so much less than the first: beyond are loops. */
const FULLER = { sure: -0.45, less: 0.1, kept: 0.6, more: 5 };

/** How sure the model was. The weights of 26 December 2026 say it on another scale than those the limits are from. */
const certaintyOf = ({ logProbs }: Answer): number =>
	logProbs.length === 0
		? 0
		: (1.5 * logProbs.reduce((sum, one) => sum + one, 0)) / logProbs.length - 0.02;

/** The longer side at which the page is to be read once more; undefined where its answer is as good as it gets. */
export async function sideForAgain(
	picture: Blob,
	answer: Seen,
): Promise<number | undefined> {
	const { width, height, readWidth, contentSize } = answer.page;
	// Where it was read at a smaller size, for want of room or speed, it has been shown so already.
	if (answer.finish !== 'stop' || readWidth !== width || certaintyOf(answer) < SURE) return;
	const words = (answer.words ?? []).flatMap(({ box }): Rect[] => {
		if (!box) return [];
		const [x, y, right, bottom] = box;
		return [{ x, y, w: right - x, h: bottom - y }];
	});
	if (words.length === 0) return;
	const share = await passedOverIn({ picture, words });
	if (share === null || share < LEAST) return;
	const seen = Math.max(...contentSize) / Math.max(width, height);
	return Math.round(Math.max(width, height) * Math.min(1, seen) * SMALLER);
}

/** How many words more the second answer has, where it has the text of the first too; 0: the first is the better one. */
export function gainOf(first: Answer, second: Answer): number {
	const [before, after] = [wordsIn(first), wordsIn(second)];
	const count = Map.groupBy(before, (word) => word);
	const kept = [...Map.groupBy(after, (word) => word)].reduce(
		(sum, [word, all]) => sum + Math.min(all.length, count.get(word)?.length ?? 0),
		0,
	);
	const isFuller =
		second.finish === 'stop' &&
		certaintyOf(second) >= Math.max(FULLER.sure, certaintyOf(first) - FULLER.less) &&
		kept >= FULLER.kept * before.length &&
		after.length >= before.length + FULLER.more;
	return isFuller ? after.length - before.length : 0;
}

const wordsIn = ({ words = [] }: Answer): string[] => words.map(({ text }) => text.toLowerCase());

/** The worker is made for each question: it is asked once a page, and the next page is minutes or seconds away. */
function passedOverIn(ask: PassedOverAsk): Promise<PassedOverAnswer> {
	const worker = overhear(
		new Worker(new URL('../../worker-passed-over.ts', import.meta.url), { type: 'module' }),
		'passed over',
	);
	return new Promise<PassedOverAnswer>((resolve) => {
		worker.addEventListener('message', ({ data }: MessageEvent<PassedOverAnswer>) => resolve(data));
		// The text is good all the same.
		worker.addEventListener('error', () => resolve(null));
		worker.postMessage(ask);
	}).finally(() => worker.terminate());
}
