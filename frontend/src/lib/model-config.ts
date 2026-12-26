// ---------------------------------------------------------------------------
// Model profiles & configuration
// ---------------------------------------------------------------------------

export type ModelProfileId =
	| 'swedish-lion'
	| 'swedish-lion-large-char'
	| 'minicpm-ocr-htr'
	| 'tridis';

interface ProfileBase {
	id: ModelProfileId;
	name: { en: string; sv: string };
	description: { en: string; sv: string };
	/** Where the text model's files are. */
	baseUrl: string;
	/** Where the region and line detection models are, when not beside the text models. */
	detectionBaseUrl?: string;
	totalSize: string;
	modelSizes: {
		layout: string;
		yolo: string;
		encoder: string;
		decoder: string;
		tokenizer: string;
	};
}

/** A TrOCR model: encoder.onnx, decoder.onnx and tokenizer.json, run on the CPU (worker-transcribe.ts). */
export interface TrocrProfile extends ProfileBase {
	reader: 'trocr';
	/** The line image size the encoder was exported for. */
	lineImage: { width: number; height: number };
}

/**
 * MiniCPM-OCR: a browser pack (lib/minicpm/pack.ts) run on WebGPU (worker-transcribe-minicpm.ts). In the
 * loading screen its vision graph is the "encoder" and its language model with the token table the "decoder".
 */
export interface MiniCpmProfile extends ProfileBase {
	reader: 'minicpm';
}

export type ModelProfile = TrocrProfile | MiniCpmProfile;

export const MODEL_PROFILES: Record<ModelProfileId, ModelProfile> = {
	'swedish-lion': {
		id: 'swedish-lion',
		// The 2024-08 release (v0.2.0), Riksarkivet/trocr-base-handwritten-hist-swe-2: its weights are these
		// files' weights, byte for byte. The name carries the release year so that the releases can be told apart.
		name: { en: 'Swedish Lion 2024', sv: 'Svenska Lejonet 2024' },
		description: {
			en: '17th\u201319th century Swedish handwriting',
			sv: 'Svensk handskrift 1600\u20131800-tal',
		},
		reader: 'trocr',
		baseUrl: 'https://huggingface.co/carpelan/htr-onnx-models/resolve/main',
		lineImage: { width: 384, height: 384 },
		totalSize: '~1.8 GB',
		modelSizes: {
			layout: '97 MB',
			yolo: '229 MB',
			encoder: '329 MB',
			decoder: '1.2 GB',
			tokenizer: '2 MB',
		},
	},
	'swedish-lion-large-char': {
		id: 'swedish-lion-large-char',
		name: { en: 'Swedish Lion 2026 (large)', sv: 'Svenska Lejonet 2026 (stor)' },
		description: {
			en: '17th\u201319th century Swedish handwriting, read character by character',
			sv: 'Svensk handskrift 1600\u20131800-tal, l\u00e4ser tecken f\u00f6r tecken',
		},
		// The 2026 release (v1.0.0), exported from Riksarkivet/swedish-lion-trocr-large-handwritten-char by
		// tools/export-trocr.
		baseUrl: 'https://huggingface.co/carpelan/swedish-lion-trocr-large-char-onnx/resolve/main',
		reader: 'trocr',
		detectionBaseUrl: 'https://huggingface.co/carpelan/htr-onnx-models/resolve/main',
		lineImage: { width: 1024, height: 192 },
		totalSize: '~2.2 GB',
		modelSizes: {
			layout: '97 MB',
			yolo: '229 MB',
			encoder: '1.2 GB',
			decoder: '773 MB',
			tokenizer: '1 KB',
		},
	},
	'minicpm-ocr-htr': {
		id: 'minicpm-ocr-htr',
		name: { en: 'MiniCPM-OCR 2026 (diffu)', sv: 'MiniCPM-OCR 2026 (diffu)' },
		description: {
			en: '17th\u201319th century Swedish handwriting, read by a small language model. Needs a graphics card (WebGPU).',
			sv: 'Svensk handskrift 1600\u20131800-tal, l\u00e4st av en liten spr\u00e5kmodell. Kr\u00e4ver grafikkort (WebGPU).',
		},
		reader: 'minicpm',
		// The browser pack of Gabriel/diffu-minicpm-ocr-htr, made by tools/export-minicpm.
		// A pack is addressed by its revision: a browser keeps the files under their address, so a new
		// pack must not appear under an old one (docs/getting-started/configuration.md).
		baseUrl:
			'https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx/resolve/17d3b1425da6aabda67f80517cc13d63f8ed55d7',
		detectionBaseUrl: 'https://huggingface.co/carpelan/htr-onnx-models/resolve/main',
		totalSize: '~2.5 GB',
		modelSizes: {
			layout: '97 MB',
			yolo: '229 MB',
			encoder: '848 MB',
			decoder: '1.3 GB',
			tokenizer: '19 MB',
		},
	},
	tridis: {
		id: 'tridis',
		name: { en: 'Tridis (Medieval)', sv: 'Tridis (Medeltida)' },
		description: {
			en: 'Medieval Latin and Scandinavian manuscripts',
			sv: 'Medeltida latinska och skandinaviska handskrifter',
		},
		reader: 'trocr',
		baseUrl: 'https://huggingface.co/carpelan/tridis/resolve/main',
		lineImage: { width: 384, height: 384 },
		totalSize: '~2.6 GB',
		modelSizes: {
			layout: '102 MB',
			yolo: '239 MB',
			encoder: '1.2 GB',
			decoder: '1.1 GB',
			tokenizer: '1 MB',
		},
	},
};

export const DEFAULT_MODEL_ID: ModelProfileId = 'swedish-lion';

/**
 * The page reader as a choice on the start screen. It is not a profile: it has no five-file layout, and
 * its files are described in reader-config.ts.
 */
export const PAGE_READER_ID = 'page-reader';
export type ModelChoice = ModelProfileId | typeof PAGE_READER_ID;

// ---------------------------------------------------------------------------
// localStorage persistence (key: ra-atr-model)
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'ra-atr-model';

export function getSelectedModelId(): ModelProfileId {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (stored && stored in MODEL_PROFILES) {
			return stored as ModelProfileId;
		}
	} catch {
		// localStorage unavailable (e.g. in workers)
	}
	return DEFAULT_MODEL_ID;
}

/** What was chosen on the start screen last: a profile, or the page reader. */
export function getModelChoice(): ModelChoice {
	try {
		if (localStorage.getItem(STORAGE_KEY) === PAGE_READER_ID) return PAGE_READER_ID;
	} catch {
		// localStorage unavailable
	}
	return getSelectedModelId();
}

export function setSelectedModelId(id: ModelChoice): void {
	try {
		localStorage.setItem(STORAGE_KEY, id);
	} catch {
		// localStorage unavailable
	}
}

export function getSelectedProfile(): ModelProfile {
	return MODEL_PROFILES[getSelectedModelId()];
}

export function getCacheName(): string {
	return `htr-models-${getSelectedModelId()}`;
}

// ---------------------------------------------------------------------------
// Existing exports (kept for backward compatibility)
// ---------------------------------------------------------------------------

export const DEFAULT_GPU_SERVER = import.meta.env.VITE_GPU_SERVER || '';

function getModelBase(): string {
	return getSelectedProfile().baseUrl;
}

function getModelUrl(path: string): string {
	return `${getModelBase()}/${path}`;
}

/** True only for an https URL whose host is exactly huggingface.co (the HF token is sent there). */
export function isHuggingFaceUrl(): boolean {
	try {
		const url = new URL(getModelBase());
		return url.protocol === 'https:' && url.hostname === 'huggingface.co';
	} catch {
		return false;
	}
}

export function getModelUrls() {
	const detection = getSelectedProfile().detectionBaseUrl ?? getModelBase();
	return {
		yolo: `${detection}/yolo-lines.onnx`,
		encoder: getModelUrl('encoder.onnx'),
		decoder: getModelUrl('decoder.onnx'),
		tokenizer: getModelUrl('tokenizer.json'),
		layout: `${detection}/rtmdet-regions.onnx`,
	};
}

/** Get HF token from sessionStorage, if set */
export function getHfToken(): string | null {
	try {
		return sessionStorage.getItem('hf_token');
	} catch {
		return null;
	}
}

/** Build fetch headers for model downloads (adds Bearer token for HF) */
export function getModelFetchHeaders(): Record<string, string> {
	const headers: Record<string, string> = {};
	if (isHuggingFaceUrl()) {
		const token = getHfToken();
		if (token) {
			headers['Authorization'] = `Bearer ${token}`;
		}
	}
	return headers;
}
