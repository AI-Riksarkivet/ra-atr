/** Looks for people, places and dates in the text of a page, one page at a time (`tagger.ts` in `@ra-atr/reading`). */
import * as ort from 'onnxruntime-web/wasm';
import {
	suggestionsIn,
	TAGGER_FILES,
	taggerPieces,
	WordCutter,
	type Suggestion,
} from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';
import { downloadAndCacheModel } from './lib/model-cache.ts';
import { onProcessor } from './lib/on-processor.ts';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build.ts';
import { threadsFor } from './lib/threads.ts';

export interface TaggerAsk {
	id: number;
	lines: readonly string[];
}
export type TaggerAnswer = { id: number } & (
	| { percent: number }
	/** Null where it went wrong. */
	| { found: readonly Suggestion[] | null }
);

watchPromises();

ort.env.wasm.numThreads = threadsFor(1 / 2, 4);
ort.env.wasm.wasmPaths = ortFiles(
	new URL(__ORT_BASE__, self.location.origin).href,
	FOR_THE_PROCESSOR,
);

interface Tagger {
	session: ort.InferenceSession;
	cutter: WordCutter;
}

const answer = (with_: TaggerAnswer): void => self.postMessage(with_);

async function load(id: number): Promise<Tagger> {
	const [model, vocabulary] = await Promise.all([
		downloadAndCacheModel(TAGGER_FILES.model, 'tagger', ({ percent }) => answer({ id, percent })),
		downloadAndCacheModel(TAGGER_FILES.vocabulary, 'tagger vocabulary', () => {}),
	]);
	const cutter = new WordCutter(new TextDecoder().decode(vocabulary));
	return { session: await onProcessor(model), cutter };
}

/** Loaded for the first page; after a failure, again for the next. */
let tagger: Promise<Tagger> | null = null;

async function look({ id, lines }: TaggerAsk): Promise<Suggestion[]> {
	tagger ??= load(id).catch((error: unknown) => {
		tagger = null;
		throw error;
	});
	const { session, cutter } = await tagger;
	const found: Suggestion[] = [];
	for (const piece of taggerPieces(lines, cutter)) {
		const row = (numbers: readonly number[]): ort.Tensor =>
			new ort.Tensor('int64', BigInt64Array.from(numbers, BigInt), [1, numbers.length]);
		const { out } = await session.run({ ids: row(piece.ids), mask: row(piece.ids.map(() => 1)) });
		found.push(...suggestionsIn(out.data as Float32Array, piece));
	}
	return found;
}

let last: Promise<void> = Promise.resolve();

self.onmessage = ({ data }: MessageEvent<TaggerAsk>) => {
	last = last.then(async () => {
		try {
			answer({ id: data.id, found: await look(data) });
		} catch (error) {
			note('warning', 'page.tags', 'The names on a page were not looked for', { error });
			answer({ id: data.id, found: null });
		}
	});
};
