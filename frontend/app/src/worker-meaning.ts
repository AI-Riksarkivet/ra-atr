/** Makes the rows of numbers that say what texts are about (`meaning.ts` in `@ra-atr/reading`). */
import { Tokenizer } from '@huggingface/tokenizers';
import type { InferenceSession, TensorConstructor } from 'onnxruntime-web/wasm';
import { piecesOf, rowOf, SAGA, SMALL, type MeaningModel } from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';
import { downloadAndCacheModel } from './lib/model-cache.ts';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build.ts';
import { threadsFor } from './lib/threads.ts';

export interface MeaningAsk {
	id: number;
	text: string;
	/** The same for as long as the worker lives. */
	model: MeaningModel['id'];
}
export type Row = Int8Array<ArrayBuffer>;
/** `away`: the model could not be fetched; `broken`: it is here, and does not run. */
export type MeaningFailure = 'away' | 'broken';
export type MeaningAnswer = { id: number } & ({ percent: number } | { row: Row | MeaningFailure });

watchPromises();

const answer = (with_: MeaningAnswer): void => self.postMessage(with_);
const base = new URL(__ORT_BASE__, self.location.origin).href;

interface Loaded {
	model: MeaningModel;
	session: InferenceSession;
	Tensor: TensorConstructor;
	tokenizer: Tokenizer;
}

/** Loaded for the first text; after a failure, again for the next. */
let loaded: Promise<Loaded> | null = null;
/** Its files have come: what goes wrong from then on is not the network's fault. */
let isFetched = false;

/** The runtime has a build for the card and one for the processor, and each is fetched only where it is used. */
async function onCard(file: ArrayBuffer): Promise<Pick<Loaded, 'session' | 'Tensor'>> {
	const ort = await import('onnxruntime-web/webgpu');
	ort.env.wasm.wasmPaths = ortFiles(base);
	// It warns that sizes are worked out on the processor, which is as it should be.
	ort.env.logLevel = 'error';
	const session = await ort.InferenceSession.create(new Uint8Array(file), {
		executionProviders: ['webgpu'],
	});
	return { session, Tensor: ort.Tensor };
}

async function onTheProcessor(file: ArrayBuffer): Promise<Pick<Loaded, 'session' | 'Tensor'>> {
	const [ort, { onProcessor }] = await Promise.all([
		import('onnxruntime-web/wasm'),
		import('./lib/on-processor.ts'),
	]);
	ort.env.wasm.numThreads = threadsFor(1 / 2, 4);
	ort.env.wasm.wasmPaths = ortFiles(base, FOR_THE_PROCESSOR);
	return { session: await onProcessor(file), Tensor: ort.Tensor };
}

async function load({ id, model: name }: MeaningAsk): Promise<Loaded> {
	isFetched = false;
	const model = name === 'saga' ? SAGA : SMALL;
	const [file, rules] = await Promise.all([
		downloadAndCacheModel(model.files.model, 'meaning', ({ percent }) => answer({ id, percent })),
		downloadAndCacheModel(model.files.tokenizer, 'meaning tokenizer', () => {}),
	]);
	isFetched = true;
	const tokenizer = new Tokenizer(JSON.parse(new TextDecoder().decode(rules)), {});
	return { model, tokenizer, ...(await (model === SAGA ? onCard(file) : onTheProcessor(file))) };
}

async function rowsFor(texts: readonly string[], of: Loaded): Promise<Row[]> {
	const { model, session, Tensor, tokenizer } = of;
	const all = texts.map((text) => piecesOf(tokenizer.encode(text).ids.map(Number)));
	const longest = Math.max(...all.map(({ length }) => length));
	const each = (number: (ids: readonly number[], at: number) => number) =>
		new Tensor(
			'int64',
			BigInt64Array.from({ length: all.length * longest }, (_, i) =>
				BigInt(number(all[Math.floor(i / longest)]!, i % longest)),
			),
			[all.length, longest],
		);
	const inputs = {
		input_ids: each((ids, at) => ids[at] ?? model.filler),
		attention_mask: each((ids, at) => (at < ids.length ? 1 : 0)),
		token_type_ids: each(() => 0),
	};
	const wanted = Object.entries(inputs).filter(([name]) => session.inputNames.includes(name));
	const said = await session.run(Object.fromEntries(wanted));
	const numbers = (await said[session.outputNames[0]!]!.getData()) as Float32Array;
	const size = numbers.length / texts.length;
	return texts.map((_, i) => rowOf(numbers.subarray(i * size, (i + 1) * size), model));
}

const waiting: MeaningAsk[] = [];
let isAtWork = false;

/** As many at once as the model takes, in the order in which they came. */
async function work(): Promise<void> {
	if (isAtWork) return;
	isAtWork = true;
	while (waiting.length > 0) {
		let asks = waiting.slice(0, 1);
		try {
			const ready = await (loaded ??= load(asks[0]!));
			asks = waiting.slice(0, ready.model.atOnce);
			const texts = asks.map(({ text }) => text);
			for (const [i, row] of (await rowsFor(texts, ready)).entries())
				answer({ id: asks[i]!.id, row });
		} catch (error) {
			loaded = null;
			note('warning', 'search.meaning', 'The model for the search by meaning failed', {
				facts: { outcome: 'failed', trouble: isFetched ? 'model' : 'network' },
				error,
			});
			for (const { id } of asks) answer({ id, row: isFetched ? 'broken' : 'away' });
		}
		waiting.splice(0, asks.length);
	}
	isAtWork = false;
}

self.onmessage = ({ data }: MessageEvent<MeaningAsk>) => {
	waiting.push(data);
	void work();
};
