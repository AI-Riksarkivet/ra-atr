/** Makes the rows of numbers that say what pictures are like (`picture-meaning.ts` in `@ra-atr/reading`). */
import type { InferenceSession, TensorConstructor } from 'onnxruntime-web/wasm';
import {
	PICTURE_MEANING_FILES as FILES,
	PICTURE_MEANING_ROW,
	pictureInput,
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

interface Loaded {
	/** Looks at a picture. */
	eye: InferenceSession;
	/** Makes the row of what that saw. */
	model: InferenceSession;
	Tensor: TensorConstructor;
	isOnCard: boolean;
}

/** What it took of a card, 0.6 GB, and some to spare. */
const ROOM = 1e9;

/** It takes a fifth of a second a picture there, and some four seconds on the processor. */
async function hasCard(): Promise<boolean> {
	const card = await graphics();
	return typeof card === 'object' && !card.isBuiltIn && (await hasRoomFor(ROOM));
}

/** Of the download, in percent: from where, and how much. The two networks come one after the other. */
const SHARES = { eye: [0, 39], model: [39, 61] } as const;

/** The files stay on this computer: what did not work on the card is made from them again for the processor. */
async function load(isOnCard: boolean): Promise<Loaded> {
	const ort = await (isOnCard ? import('onnxruntime-web/webgpu') : import('onnxruntime-web/wasm'));
	if (isOnCard) ort.env.logLevel = 'error';
	else ort.env.wasm.numThreads = threadsFor(1 / 2, 4);
	ort.env.wasm.wasmPaths = isOnCard ? ortFiles(base) : ortFiles(base, FOR_THE_PROCESSOR);
	const open = async (which: 'eye' | 'model'): Promise<InferenceSession> => {
		const [from, share] = SHARES[which];
		const weights = FILES[`${which}Weights`];
		const [graph, data] = await Promise.all([
			downloadAndCacheModel(FILES[which], `picture ${which}`, () => {}),
			downloadAndCacheModel(weights, `picture ${which} weights`, ({ percent }) =>
				answer({ percent: Math.round(from + (percent * share) / 100) }),
			),
		]);
		return ort.InferenceSession.create(new Uint8Array(graph), {
			executionProviders: [isOnCard ? 'webgpu' : 'wasm'],
			externalData: [{ path: weights.split('/').at(-1)!, data: new Uint8Array(data) }],
		});
	};
	// One after the other: less is in memory at once.
	const eye = await open('eye');
	return { eye, model: await open('model'), Tensor: ort.Tensor, isOnCard };
}

const toProcessor = (error: unknown): Promise<Loaded> => {
	note('warning', 'picture.like', 'The graphics card could not look at pictures', { error });
	return load(false);
};

let loaded: Promise<Loaded> = hasCard().then((has) =>
	has ? load(true).catch(toProcessor) : load(false),
);
loaded.catch((error) => {
	note('warning', 'picture.like', 'How like pictures are could not be looked at', { error });
	answer({ failed: true });
});

async function rowFor({ eye, model, Tensor }: Loaded, picture: Blob): Promise<Row> {
	const { patches, places, ids } = pictureInput(await pixelsOf(picture));
	const { image_features: seen } = await eye.run({
		pixel_values: new Tensor('float32', patches.data, patches.dims),
		pixel_position_ids: new Tensor('int64', places.data, places.dims),
	});
	const nothing = () => new Tensor('float32', new Float32Array(0), [0, 512]);
	const { sentence_embedding: row } = await model.run(
		{
			input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
			attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), [1, ids.length]),
			image_features: seen!,
			video_features: nothing(),
			audio_features: nothing(),
		},
		['sentence_embedding'],
	);
	return rowOf((await row!.getData()) as Float32Array, PICTURE_MEANING_ROW);
}

/** One picture at a time. */
let last: Promise<void> = Promise.resolve();

self.onmessage = ({ data: { id, picture } }: MessageEvent<PictureAsk>) => {
	last = last.then(async () => {
		const ready = await loaded.catch(() => null);
		if (!ready) return;
		try {
			const said = await rowFor(ready, picture).catch(async (error: unknown) => {
				if (!ready.isOnCard) throw error;
				loaded = toProcessor(error);
				return rowFor(await loaded, picture);
			});
			answer({ id, said });
		} catch (error) {
			note('warning', 'picture.like', 'A picture could not be looked at', { error });
			answer({ failed: true });
		}
	});
};
