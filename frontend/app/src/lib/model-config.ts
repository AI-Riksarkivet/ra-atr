// ---------------------------------------------------------------------------
// Model profiles & configuration
// ---------------------------------------------------------------------------

export type ModelProfileId =
	| 'swedish-lion'
	| 'swedish-lion-large-char'
	| 'minicpm-ocr-htr'
	| 'tridis';

/** What most models here are made to read. */
export const FOR_HANDWRITING = { en: 'for handwriting', sv: 'för handskrift' };

interface ProfileBase {
	id: ModelProfileId;
	name: { en: string; sv: string };
	reads: { en: string; sv: string };
	description: { en: string; sv: string };
	/** Where the text model's files are. */
	baseUrl: string;
	/** Where the region and line detection models are, when not beside the text models. */
	detectionBaseUrl?: string;
	/** What each part weighs to download, in megabytes. */
	modelSizes: Record<'layout' | 'yolo' | 'encoder' | 'decoder' | 'tokenizer', number>;
}

/** A TrOCR model: encoder.onnx, decoder.onnx and tokenizer.json, run on the CPU (worker-transcribe.ts). */
export interface TrocrProfile extends ProfileBase {
	reader: 'trocr';
	/** The line image size the encoder was exported for. */
	lineImage: { width: number; height: number };
	/** See `BrowserEngine`. */
	processor: { memory: number; minutes: number };
}

/**
 * MiniCPM-OCR: a browser pack (lib/minicpm/pack.ts) run on WebGPU (worker-transcribe-minicpm.ts). In the
 * loading screen its vision graph is the "encoder" and its language model with the token table the "decoder".
 */
export interface MiniCpmProfile extends ProfileBase {
	reader: 'minicpm';
	/** See `BrowserEngine`. */
	card: { loaded: number; most: number };
}

export type ModelProfile = TrocrProfile | MiniCpmProfile;

/** Where the two models are that find a page's regions and lines. */
const FINDERS = 'https://huggingface.co/carpelan/htr-onnx-models/resolve/main';

/**
 * The files of a model are addressed by their revision: a browser keeps them under their address, so new ones must not
 * appear under an old one. Where the files of a model move, their former addresses go into `FORMER_FILES`.
 */
export const MODEL_PROFILES: Record<ModelProfileId, ModelProfile> = {
	'swedish-lion': {
		id: 'swedish-lion',
		// The 2024-08 release (v0.2.0), exported from Riksarkivet/trocr-base-handwritten-hist-swe-2 by
		// tools/export-trocr. The name carries the release year so that the releases can be told apart.
		name: { en: 'Swedish Lion 2024', sv: 'Svenska Lejonet 2024' },
		reads: FOR_HANDWRITING,
		description: { en: 'Swedish, 17th–19th century.', sv: 'Svenska, 1600–1800-talet.' },
		reader: 'trocr',
		baseUrl:
			'https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2-onnx/resolve/9b0d279b0595727ba7e437d6e7eff44d7e22fde7',
		detectionBaseUrl: FINDERS,
		lineImage: { width: 384, height: 384 },
		processor: { memory: 4, minutes: 1.5 },
		modelSizes: {
			layout: 102,
			yolo: 239,
			encoder: 421,
			decoder: 1122,
			tokenizer: 4,
		},
	},
	'swedish-lion-large-char': {
		id: 'swedish-lion-large-char',
		name: { en: 'Swedish Lion 2026 (large)', sv: 'Svenska Lejonet 2026 (stor)' },
		reads: FOR_HANDWRITING,
		description: {
			en: 'Swedish, 17th–19th century. Reads character by character.',
			sv: 'Svenska, 1600–1800-talet. Läser tecken för tecken.',
		},
		// The 2026 release (v1.0.0), exported from Riksarkivet/swedish-lion-trocr-large-handwritten-char by
		// tools/export-trocr.
		baseUrl:
			'https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char-onnx/resolve/cec2c40a3124cd05798ad3cb7eb35b4e0352942f',
		reader: 'trocr',
		detectionBaseUrl: FINDERS,
		lineImage: { width: 1024, height: 192 },
		processor: { memory: 4, minutes: 5 },
		modelSizes: {
			layout: 102,
			yolo: 239,
			encoder: 1317,
			decoder: 709,
			tokenizer: 0.001,
		},
	},
	'minicpm-ocr-htr': {
		id: 'minicpm-ocr-htr',
		name: { en: 'MiniCPM-OCR 2026 (diffu)', sv: 'MiniCPM-OCR 2026 (diffu)' },
		reads: FOR_HANDWRITING,
		description: {
			en: 'Swedish, 17th–19th century. A small language model that reads line by line.',
			sv: 'Svenska, 1600–1800-talet. En liten språkmodell som läser rad för rad.',
		},
		reader: 'minicpm',
		// The browser pack of Gabriel/diffu-minicpm-ocr-htr, made by tools/export-minicpm.
		baseUrl:
			'https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx/resolve/17d3b1425da6aabda67f80517cc13d63f8ed55d7',
		detectionBaseUrl: FINDERS,
		card: { loaded: 3.6, most: 4 },
		modelSizes: {
			layout: 102,
			yolo: 239,
			encoder: 848,
			decoder: 1300,
			tokenizer: 19,
		},
	},
	tridis: {
		id: 'tridis',
		name: { en: 'Tridis', sv: 'Tridis' },
		reads: { en: 'for medieval manuscripts', sv: 'för medeltida handskrifter' },
		description: { en: 'Latin and Scandinavian.', sv: 'Latin och skandinaviska språk.' },
		reader: 'trocr',
		baseUrl: 'https://huggingface.co/carpelan/tridis/resolve/main',
		lineImage: { width: 384, height: 384 },
		processor: { memory: 5, minutes: 7 },
		modelSizes: {
			layout: 102,
			yolo: 239,
			encoder: 1200,
			decoder: 1100,
			tokenizer: 1,
		},
	},
};

/**
 * What an earlier version of the app downloaded, and none reads any more: the Swedish Lions' files until December 2026.
 * They go when the app starts (`forgetFormer` in engine/engines.ts), and give back up to four gigabytes.
 */
export const FORMER_FILES: readonly string[] = [
	'htr-onnx-models',
	'swedish-lion-trocr-large-char-onnx',
].flatMap((folder) =>
	['encoder.onnx', 'decoder.onnx', 'tokenizer.json'].map(
		(file) => `https://huggingface.co/carpelan/${folder}/resolve/main/${file}`,
	),
);

export const DEFAULT_GPU_SERVER = import.meta.env.VITE_GPU_SERVER || '';

/** Where the files of a profile's TrOCR layout are, and its two detection models, which every profile has. */
export function getModelUrls(profile: ModelProfile) {
	const detection = profile.detectionBaseUrl ?? profile.baseUrl;
	return {
		yolo: `${detection}/yolo-lines.onnx`,
		encoder: `${profile.baseUrl}/encoder.onnx`,
		decoder: `${profile.baseUrl}/decoder.onnx`,
		tokenizer: `${profile.baseUrl}/tokenizer.json`,
		layout: `${detection}/rtmdet-regions.onnx`,
	};
}

/** The headers to download a model's file with. The person's own Hugging Face token goes there, and nowhere else. */
export function getModelFetchHeaders(url: string): Record<string, string> {
	if (new URL(url).origin !== 'https://huggingface.co') return {};
	try {
		const token = sessionStorage.getItem('hf_token');
		return token ? { Authorization: `Bearer ${token}` } : {};
	} catch {
		// Storage is turned off.
		return {};
	}
}
