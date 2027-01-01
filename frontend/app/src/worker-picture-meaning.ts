/** Makes the rows of numbers that say what pictures are like, and words (`picture-meaning.ts` in `@ra-atr/reading`). */
import { Tokenizer } from '@huggingface/tokenizers';
import type { InferenceSession, TensorConstructor } from 'onnxruntime-web/wasm';
import {
	PICTURE_MEANING_FILES as FILES,
	PICTURE_MEANING_ROW,
	PICTURE_WORDS_FILE,
	PICTURE_WORDS_SIZE,
	pictureInput,
	questionOf,
	rowOf,
} from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';
import { downloadAndCacheModel } from './lib/model-cache.ts';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build.ts';
import { pixelsOf } from './lib/scans/pixels-of.ts';
import { threadsFor } from './lib/threads.ts';
import { graphics, hasRoomFor } from './lib/webgpu.ts';
import type { PictureAnswer, PictureAsk } from './lib/workspace/picture-look.svelte.ts';

export type Row = Int8Array<ArrayBuffer>;

watchPromises();

const answer = (with_: PictureAnswer<Row>): void => self.postMessage(with_);
const base = new URL(__ORT_BASE__, self.location.origin).href;

/** What a worker needs of the model, with its size in MB. */
const PARTS = {
	/** Cuts words into pieces. */
	words: PICTURE_WORDS_SIZE,
	/** Looks at a picture. */
	eye: 110,
	/** Makes the row, of pieces or of what the eye saw. */
	model: 174,
} as const;
type Part = keyof typeof PARTS;

interface Loaded {
	words: Tokenizer | null;
	eye: InferenceSession | null;
	model: InferenceSession;
	ort: { Tensor: TensorConstructor };
	isOnCard: boolean;
}

/** What it took of a card, 0.6 GB, and some to spare. */
const ROOM = 1e9;

/** It takes a fifth of a second a picture there, and some four seconds on the processor. */
async function hasCard(): Promise<boolean> {
	const card = await graphics();
	return typeof card === 'object' && !card.isBuiltIn && (await hasRoomFor(ROOM));
}

/** The files stay on this computer: what did not work on the card is made from them again for the processor. */
async function load(parts: ReadonlySet<Part>, isOnCard: boolean): Promise<Loaded> {
	const ort = await (isOnCard ? import('onnxruntime-web/webgpu') : import('onnxruntime-web/wasm'));
	if (isOnCard) ort.env.logLevel = 'error';
	else ort.env.wasm.numThreads = threadsFor(1 / 2, 4);
	ort.env.wasm.wasmPaths = isOnCard ? ortFiles(base) : ortFiles(base, FOR_THE_PROCESSOR);
	const all = [...parts].reduce((sum, part) => sum + PARTS[part], 0);
	let before = 0;
	const fetched = async (part: Part, file: string): Promise<Uint8Array<ArrayBuffer>> => {
		const from = before;
		const bytes = await downloadAndCacheModel(file, `picture ${part}`, ({ percent }) =>
			answer({ percent: Math.round((from * 100 + PARTS[part] * percent) / all) }),
		);
		before += PARTS[part];
		return new Uint8Array(bytes);
	};
	const open = async (part: 'eye' | 'model'): Promise<InferenceSession> => {
		const weights = FILES[`${part}Weights`];
		const [graph, data] = await Promise.all([
			downloadAndCacheModel(FILES[part], `picture ${part} network`, () => {}),
			fetched(part, weights),
		]);
		return ort.InferenceSession.create(new Uint8Array(graph), {
			executionProviders: [isOnCard ? 'webgpu' : 'wasm'],
			externalData: [{ path: weights.split('/').at(-1)!, data }],
		});
	};
	// One after the other: less is in memory at once.
	const words = parts.has('words')
		? new Tokenizer(
				JSON.parse(new TextDecoder().decode(await fetched('words', PICTURE_WORDS_FILE))),
				{},
			)
		: null;
	const eye = parts.has('eye') ? await open('eye') : null;
	return { words, eye, model: await open('model'), ort, isOnCard };
}

const partsFor = (first: PictureAsk): ReadonlySet<Part> => {
	if ('picture' in first) return new Set(['eye', 'model']);
	return new Set(first.isAlone ? ['words', 'model'] : ['words', 'eye', 'model']);
};

function toProcessor(parts: ReadonlySet<Part>, error: unknown): Promise<Loaded> {
	note('warning', 'picture.like', 'The graphics card could not look at pictures', { error });
	return load(parts, false);
}

let needed: ReadonlySet<Part> = new Set();
let loaded: Promise<Loaded> | null = null;

/** What is asked first tells what has to be there. */
function startFor(first: PictureAsk): Promise<Loaded> {
	needed = partsFor(first);
	return hasCard().then((has) =>
		has
			? load(needed, true).catch((error: unknown) => toProcessor(needed, error))
			: load(needed, false),
	);
}

async function rowFor({ words, eye, model, ort }: Loaded, asked: PictureAsk): Promise<Row> {
	const { Tensor } = ort;
	const nothing = () => new Tensor('float32', new Float32Array(0), [0, 512]);
	let ids: readonly number[];
	let seen = nothing();
	if ('words' in asked) ids = words!.encode(questionOf(asked.words)).ids.map(Number);
	else {
		const input = pictureInput(await pixelsOf(asked.picture));
		const { patches, places } = input;
		ids = input.ids;
		const { image_features } = await eye!.run({
			pixel_values: new Tensor('float32', patches.data, patches.dims),
			pixel_position_ids: new Tensor('int64', places.data, places.dims),
		});
		seen = image_features as typeof seen;
	}
	const { sentence_embedding: row } = await model.run(
		{
			input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
			attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), [1, ids.length]),
			image_features: seen,
			video_features: nothing(),
			audio_features: nothing(),
		},
		['sentence_embedding'],
	);
	return rowOf((await row!.getData()) as Float32Array, PICTURE_MEANING_ROW);
}

/** One at a time. */
let last: Promise<void> = Promise.resolve();

self.onmessage = ({ data: asked }: MessageEvent<PictureAsk>) => {
	last = last.then(async () => {
		try {
			loaded ??= startFor(asked);
			const ready = await loaded;
			const said = await rowFor(ready, asked).catch(async (error: unknown) => {
				if (!ready.isOnCard) throw error;
				loaded = toProcessor(needed, error);
				return rowFor(await loaded, asked);
			});
			answer({ id: asked.id, said });
		} catch (error) {
			note('warning', 'picture.like', 'How like pictures are could not be looked at', { error });
			answer({ failed: true });
		}
	});
};
