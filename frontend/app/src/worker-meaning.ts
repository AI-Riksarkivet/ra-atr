/** Makes the rows of numbers that say what texts are about (`meaning.ts` in `@ra-atr/reading`). */
import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web/wasm';
import { MEANING_FILES, piecesOf, rowOf } from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';
import { downloadAndCacheModel } from './lib/model-cache.ts';
import { onProcessor } from './lib/on-processor.ts';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build.ts';
import { threadsFor } from './lib/threads.ts';

export interface MeaningAsk {
	id: number;
	text: string;
}
export type Row = Int8Array<ArrayBuffer>;
/** `away`: the model could not be fetched; `broken`: it is here, and does not run. */
export type MeaningFailure = 'away' | 'broken';
export type MeaningAnswer = { id: number } & ({ percent: number } | { row: Row | MeaningFailure });

watchPromises();

const answer = (with_: MeaningAnswer): void => self.postMessage(with_);

ort.env.wasm.numThreads = threadsFor(1 / 2, 4);
ort.env.wasm.wasmPaths = ortFiles(
	new URL(__ORT_BASE__, self.location.origin).href,
	FOR_THE_PROCESSOR,
);

interface Model {
	session: ort.InferenceSession;
	tokenizer: Tokenizer;
}

/** Loaded for the first text; after a failure, again for the next. */
let model: Promise<Model> | null = null;
/** Its files have come: what goes wrong from then on is not the network's fault. */
let isFetched = false;

async function load(id: number): Promise<Model> {
	isFetched = false;
	const [file, rules] = await Promise.all([
		downloadAndCacheModel(MEANING_FILES.model, 'meaning', ({ percent }) => answer({ id, percent })),
		downloadAndCacheModel(MEANING_FILES.tokenizer, 'meaning tokenizer', () => {}),
	]);
	isFetched = true;
	const tokenizer = new Tokenizer(JSON.parse(new TextDecoder().decode(rules)), {});
	return { session: await onProcessor(file), tokenizer };
}

async function rowFor(text: string, { session, tokenizer }: Model): Promise<Row> {
	const ids = piecesOf(tokenizer.encode(text).ids.map(Number));
	const each = (of: (id: number) => number): ort.Tensor =>
		new ort.Tensor(
			'int64',
			BigInt64Array.from(ids, (id) => BigInt(of(id))),
			[1, ids.length],
		);
	const inputs: Record<string, ort.Tensor> = {
		input_ids: each((id) => id),
		attention_mask: each(() => 1),
		token_type_ids: each(() => 0),
	};
	const said = await session.run(
		Object.fromEntries(session.inputNames.map((name) => [name, inputs[name]!])),
	);
	return rowOf(said[session.outputNames[0]!]!.data as Float32Array);
}

let last: Promise<void> = Promise.resolve();

self.onmessage = ({ data: { id, text } }: MessageEvent<MeaningAsk>) => {
	last = last.then(async () => {
		try {
			answer({ id, row: await rowFor(text, await (model ??= load(id))) });
		} catch (error) {
			model = null;
			note('warning', 'search.meaning', 'The model for the search by meaning failed', {
				facts: { outcome: 'failed', trouble: isFetched ? 'model' : 'network' },
				error,
			});
			answer({ id, row: isFetched ? 'broken' : 'away' });
		}
	});
};
