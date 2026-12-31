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
	licence: Licence;
	/** Where the text model's files are. */
	baseUrl: string;
	/** What each part weighs to download, in megabytes. */
	modelSizes: Record<'layout' | 'yolo' | 'encoder' | 'decoder' | 'tokenizer', number>;
}

/** The picture of a line, as the encoder takes it. */
export interface LineImage {
	/** The size that it was exported for. */
	width: number;
	height: number;
	/**
	 * How much of the line's box is left out above and below, as a share of its height: what is there is mostly of the
	 * lines beside it. Measured for each model; unset: nothing.
	 */
	trim?: number;
}

/** A TrOCR model: encoder.onnx, decoder.onnx and tokenizer.json, run on the CPU (worker-transcribe.ts). */
export interface TrocrProfile extends ProfileBase {
	reader: 'trocr';
	lineImage: LineImage;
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

/** Under which a model may be used. */
export type Licence = 'AGPL-3.0' | 'Apache-2.0' | 'CC BY 4.0' | 'MIT' | 'OpenMDW-1.1';

/** Whoever publishes something made with the model has to name who made it. */
export const isCreditAsked = (licence: Licence): boolean => licence === 'CC BY 4.0';

/** The two models that find a page's lines and regions, Riksarkivet's: which, stands on that page. */
const FINDERS =
	'https://huggingface.co/Gabriel/htr-finders-onnx/resolve/39bc68bfcd74774ab15818e66e8364f9fbf8c504';
export const FINDER_FILES = { lines: `${FINDERS}/lines.onnx`, regions: `${FINDERS}/regions.onnx` };
/** In megabytes. */
const FINDER_SIZES = { layout: 102, yolo: 42 };
export const FINDERS_SIZE = FINDER_SIZES.layout + FINDER_SIZES.yolo;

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
		licence: 'Apache-2.0',
		reader: 'trocr',
		baseUrl:
			'https://huggingface.co/Riksarkivet/trocr-base-handwritten-hist-swe-2-onnx/resolve/9b0d279b0595727ba7e437d6e7eff44d7e22fde7',
		lineImage: { width: 384, height: 384, trim: 0.12 },
		processor: { memory: 4, minutes: 1.5 },
		modelSizes: {
			...FINDER_SIZES,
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
		licence: 'CC BY 4.0',
		// The 2026 release (v1.0.0), exported by tools/export-trocr.
		baseUrl:
			'https://huggingface.co/Riksarkivet/swedish-lion-trocr-large-handwritten-char-onnx/resolve/cec2c40a3124cd05798ad3cb7eb35b4e0352942f',
		reader: 'trocr',
		lineImage: { width: 1024, height: 192, trim: 0.12 },
		processor: { memory: 4, minutes: 5 },
		modelSizes: {
			...FINDER_SIZES,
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
		licence: 'Apache-2.0',
		reader: 'minicpm',
		// Its browser pack, made by tools/export-minicpm.
		baseUrl:
			'https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx/resolve/17d3b1425da6aabda67f80517cc13d63f8ed55d7',
		card: { least: 3.9, most: 3.9 },
		modelSizes: {
			...FINDER_SIZES,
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
		licence: 'MIT',
		reader: 'trocr',
		baseUrl:
			'https://huggingface.co/carpelan/tridis/resolve/f70fe550bfbd469dfaa76dbfeb7ae3cff8695786',
		lineImage: { width: 384, height: 384 },
		processor: { memory: 5, minutes: 7 },
		modelSizes: {
			...FINDER_SIZES,
			encoder: 1200,
			decoder: 1100,
			tokenizer: 1,
		},
	},
};

const TAGGER_BEFORE =
	'https://huggingface.co/Gabriel/gliner2.5-swe-historical-ner-onnx/resolve/7326311d44e7591612da4739a56a23e06230d839';

/**
 * What an earlier version of the app downloaded, and none reads any more: the Swedish Lions' and Tridis' files, the
 * former finders, and the first model that suggested tags, all until December 2026. They go when the app starts (`forgetFormer` in engine/engines.ts), and
 * give back up to four gigabytes.
 */
export const FORMER_FILES: readonly string[] = [
	...['htr-onnx-models', 'swedish-lion-trocr-large-char-onnx', 'tridis'].flatMap((folder) =>
		[
			'encoder.onnx',
			'decoder.onnx',
			'tokenizer.json',
			'yolo-lines.onnx',
			'rtmdet-regions.onnx',
		].map((file) => `https://huggingface.co/carpelan/${folder}/resolve/main/${file}`),
	),
	`${TAGGER_BEFORE}/model_q4.onnx`,
	`${TAGGER_BEFORE}/vocabulary.json`,
];

export const DEFAULT_GPU_SERVER = import.meta.env.VITE_GPU_SERVER || '';

/** Where the files of a profile's TrOCR layout are, and its two detection models, which every profile has. */
export function getModelUrls(profile: ModelProfile) {
	return {
		yolo: FINDER_FILES.lines,
		encoder: `${profile.baseUrl}/encoder.onnx`,
		decoder: `${profile.baseUrl}/decoder.onnx`,
		tokenizer: `${profile.baseUrl}/tokenizer.json`,
		layout: FINDER_FILES.regions,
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
