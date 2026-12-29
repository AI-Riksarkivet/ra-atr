/** Looks for names of the wanted kinds in the text of a page, one page at a time (`tagger.ts` in `@ra-atr/reading`). */
import type { InferenceSession, Tensor, TensorConstructor } from 'onnxruntime-web/wasm';
import {
	suggestionsIn,
	TAGGER_FILES,
	TAGGER_KINDS,
	TAGGER_SIZES,
	taggerInputs,
	taggerPieces,
	WordCutter,
	type Suggestion,
	type TaggerAnswers,
	type TaggerPiece,
	type Vocabulary,
	type Wanted,
} from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';
import { downloadAndCacheModel } from './lib/model-cache.ts';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build.ts';
import { threadsFor } from './lib/threads.ts';
import { graphics } from './lib/webgpu.ts';

export interface TaggerAsk {
	id: number;
	lines: readonly string[];
	wanted: readonly Wanted[];
}
export type TaggerAnswer = { id: number } & (
	| { percent: number }
	| { found: readonly Suggestion[] | TaggerFailure }
);
/** `away`: the model could not be fetched; `broken`: it is here, and does not run. */
export type TaggerFailure = 'away' | 'broken';

watchPromises();

interface Tagger {
	/** What the model says of a piece. */
	says: (piece: TaggerPiece) => Promise<TaggerAnswers>;
	/** On a graphics card every piece is filled up to the same size (`TAGGER_SIZES`). */
	isFilledUp: boolean;
}

const answer = (with_: TaggerAnswer): void => self.postMessage(with_);
const base = new URL(__ORT_BASE__, self.location.origin).href;

/** The runtime has a build for the card and one for the processor, and each is fetched only where it is used. */
async function onCard(model: ArrayBuffer): Promise<Tagger> {
	const ort = await import('onnxruntime-web/webgpu');
	ort.env.wasm.wasmPaths = ortFiles(base);
	// It warns that sizes are worked out on the processor, which is as it should be.
	ort.env.logLevel = 'error';
	const session = await ort.InferenceSession.create(new Uint8Array(model), {
		executionProviders: ['webgpu'],
		freeDimensionOverrides: TAGGER_SIZES,
	});
	return tagging(session, ort.Tensor, true);
}

async function onTheProcessor(model: ArrayBuffer): Promise<Tagger> {
	const [ort, { onProcessor }] = await Promise.all([
		import('onnxruntime-web/wasm'),
		import('./lib/on-processor.ts'),
	]);
	ort.env.wasm.numThreads = threadsFor(1 / 2, 4);
	ort.env.wasm.wasmPaths = ortFiles(base, FOR_THE_PROCESSOR);
	return tagging(await onProcessor(model), ort.Tensor, false);
}

const tagging = (session: InferenceSession, Tensor: TensorConstructor, isFilledUp: boolean) => ({
	isFilledUp,
	says: async (piece: TaggerPiece): Promise<TaggerAnswers> => {
		const inputs = Object.entries(taggerInputs(piece, isFilledUp)).map(
			([name, { numbers, dims }]) =>
				[name, new Tensor('int64', BigInt64Array.from(numbers, BigInt), dims)] as const,
		);
		const { out, begins, ends } = await session.run(Object.fromEntries(inputs));
		const numbers = async (tensor?: Tensor) => (await tensor!.getData()) as Float32Array;
		return { out: await numbers(out), begins: await numbers(begins), ends: await numbers(ends) };
	},
});

const file = (id: number): Promise<ArrayBuffer> =>
	downloadAndCacheModel(TAGGER_FILES.model, 'tagger', ({ percent }) => answer({ id, percent }));

/** A card that is a part of the processor is no faster than it. */
const hasCard = async (): Promise<boolean> => {
	const card = await graphics();
	return typeof card === 'object' && !card.isBuiltIn;
};

/** Loaded for the first page; after a failure, again for the next. */
let tagger: Promise<Tagger> | null = null;
let cutter: Promise<WordCutter> | null = null;
let isCardUnfit = false;
/** Its files have come: what goes wrong from then on is not the network's fault. */
let isFetched = false;

async function load(id: number): Promise<Tagger> {
	const [model] = await Promise.all([file(id), (cutter ??= loadCutter())]);
	isFetched = true;
	return !isCardUnfit && (await hasCard()) ? onCard(model) : onTheProcessor(model);
}

const loadCutter = async (): Promise<WordCutter> => {
	const vocabulary = await downloadAndCacheModel(
		TAGGER_FILES.vocabulary,
		'tagger vocabulary',
		() => {},
	);
	return new WordCutter(JSON.parse(new TextDecoder().decode(vocabulary)) as Vocabulary);
};

async function look({ id, lines, wanted }: TaggerAsk): Promise<Suggestion[]> {
	const [{ says, isFilledUp }, words] = await Promise.all([
		(tagger ??= load(id)),
		(cutter ??= loadCutter()),
	]);
	const found: Suggestion[] = [];
	for (let from = 0; from < wanted.length; from += TAGGER_KINDS) {
		const some = wanted.slice(from, from + TAGGER_KINDS);
		for (const piece of taggerPieces(lines, some, words)) {
			const more = suggestionsIn(await says(piece), piece, some, isFilledUp);
			// A word has one tag at most.
			found.push(...more.filter((one) => !found.some((other) => meet(one, other))));
		}
	}
	return found;
}

const meet = (a: Suggestion, b: Suggestion): boolean =>
	a.line === b.line && a.from < b.to && b.from < a.to;

/** Where the card fails, once more on the processor, and from then on there. */
async function lookSurely(ask: TaggerAsk): Promise<Suggestion[]> {
	try {
		return await look(ask);
	} catch (error) {
		tagger = cutter = null;
		if (!isFetched || isCardUnfit || !(await hasCard())) throw error;
		note('warning', 'page.tags', 'The names were not found on the graphics card', { error });
		isCardUnfit = true;
		return lookSurely(ask);
	}
}

let last: Promise<void> = Promise.resolve();

self.onmessage = ({ data }: MessageEvent<TaggerAsk>) => {
	last = last.then(async () => {
		const began = performance.now();
		const facts = { lines: data.lines.length };
		const took = () => performance.now() - began;
		try {
			const found = await lookSurely(data);
			answer({ id: data.id, found });
			note('info', 'page.tags', 'Names were looked for on a page', {
				facts: { ...facts, outcome: found.length > 0 ? 'found' : 'nothing', places: found.length },
				took: took(),
			});
		} catch (error) {
			note('warning', 'page.tags', 'The names on a page were not looked for', {
				facts: { ...facts, outcome: 'failed', trouble: isFetched ? 'model' : 'network' },
				took: took(),
				error,
			});
			answer({ id: data.id, found: isFetched ? 'broken' : 'away' });
		}
	});
};
