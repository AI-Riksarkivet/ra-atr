// ---------------------------------------------------------------------------
// Model profiles & configuration
// ---------------------------------------------------------------------------

export type ModelProfileId =
	| 'swedish-lion'
	| 'swedish-lion-large-char'
	| 'minicpm-ocr-htr'
	| 'tridis';

/** What the pages are that a model was made to read. */
export type Kind = 'handwriting' | 'print' | 'medieval';

interface ProfileBase {
	id: ModelProfileId;
	name: { en: string; sv: string };
	kind: Kind;
	/** How it reads, and in what it differs from the others for such pages. */
	description: { en: string; sv: string };
	/** The model that the files were made from: its repository on Hugging Face. */
	repo: string;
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
	card: { least: number; most: number };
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
		// The 2024-08 release (v0.2.0), exported by tools/export-trocr. The name carries the release year so that the
		// releases can be told apart.
		name: { en: 'Swedish Lion 2024', sv: 'Svenska Lejonet 2024' },
		kind: 'handwriting',
		description: {
			en: 'Reads line by line. Quickest without a graphics card, but makes more mistakes.',
			sv: 'Läser rad för rad. Snabbast utan grafikkort, men gör fler fel.',
		},
		repo: 'Riksarkivet/trocr-base-handwritten-hist-swe-2',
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
		kind: 'handwriting',
		description: {
			en: 'Reads line by line. Fewer mistakes than Swedish Lion 2024, but slower.',
			sv: 'Läser rad för rad. Färre fel än Svenska Lejonet 2024, men långsammare.',
		},
		repo: 'Riksarkivet/swedish-lion-trocr-large-handwritten-char',
		// The 2026 release (v1.0.0), exported by tools/export-trocr.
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
		kind: 'handwriting',
		description: {
			en: 'Reads line by line, with a small language model.',
			sv: 'Läser rad för rad, med en liten språkmodell.',
		},
		repo: 'Gabriel/diffu-minicpm-ocr-htr',
		reader: 'minicpm',
		// Its browser pack, made by tools/export-minicpm.
		baseUrl:
			'https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx/resolve/17d3b1425da6aabda67f80517cc13d63f8ed55d7',
		detectionBaseUrl: FINDERS,
		card: { least: 3.9, most: 3.9 },
		modelSizes: {
			layout: 102,
			yolo: 239,
			encoder: 889,
			decoder: 1358,
			tokenizer: 20,
		},
	},
	tridis: {
		id: 'tridis',
		name: { en: 'Tridis', sv: 'Tridis' },
		kind: 'medieval',
		description: {
			en: 'Reads line by line, and writes abbreviations out in full.',
			sv: 'Läser rad för rad, och skriver ut förkortningar.',
		},
		repo: 'magistermilitum/tridis_v2_HTR_historical_manuscripts',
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

const TAGGER_BEFORE =
	'https://huggingface.co/Gabriel/gliner2.5-swe-historical-ner-onnx/resolve/7326311d44e7591612da4739a56a23e06230d839';

/**
 * What an earlier version of the app downloaded, and none reads any more: the Swedish Lions' files, and the first model
 * that suggested tags, both until December 2026. They go when the app starts (`forgetFormer` in engine/engines.ts), and
 * give back up to four gigabytes.
 */
export const FORMER_FILES: readonly string[] = [
	...['htr-onnx-models', 'swedish-lion-trocr-large-char-onnx'].flatMap((folder) =>
		['encoder.onnx', 'decoder.onnx', 'tokenizer.json'].map(
			(file) => `https://huggingface.co/carpelan/${folder}/resolve/main/${file}`,
		),
	),
	`${TAGGER_BEFORE}/model_q4.onnx`,
	`${TAGGER_BEFORE}/vocabulary.json`,
];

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
