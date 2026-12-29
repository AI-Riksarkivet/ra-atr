/**
 * The page readers that run in this browser, and where their files come from.
 *
 * Each repository is read at one pinned revision: what is said here of its files, and the sizes in reader/types.ts,
 * hold for that revision only.
 */
import { PAGE_READERS } from '@ra-atr/reading';
import type { Rule } from './reader/runner';
import type { InitializeOptions, PackName } from './reader/types';

export type PageModelId = 'page-reader' | 'print-reader';

export interface PageModel {
	/** The repository of the model: its name in the record of what it reads. */
	repo: string;
	/** The download in megabytes, for the choice of an engine. */
	megabytes: number;
	/** The folder of this browser's private files that the model is kept in. */
	store: string;
	/** What it is loaded with. An address that begins with `/` is on this site. */
	files: Pick<
		InitializeOptions,
		'modelBase' | 'packFolders' | 'tokenizerBase' | 'decodersBase' | 'encodersBase' | 'own'
	>;
	/** What it is decoded with; unset: reader/runner.ts PUBLISHED. */
	rule?: Rule;
	/** The longest answer in tokens, for which the graphics card needs room; unset: reader/runner.ts MAX_NEW. */
	maxNewTokens?: number;
}

const at = (repo: string, revision: string) =>
	`https://huggingface.co/${repo}/resolve/${revision}/`;

const HANDWRITING = PAGE_READERS['page-reader'].repo;
const HANDWRITING_ROOT = at(HANDWRITING, 'd69f2d73dcf1a79c286910c00cc9df56a6e428d0');
/** The CPU pack sits beside the browser packs on the repository. */
const PACK_FOLDERS: Partial<Record<PackName, string>> = { fp16: '../fp16' };

const PRINT = PAGE_READERS['print-reader'].repo;
const PRINT_ROOT = at(PRINT, 'c06ae3d0360b0c7ad02dd2c8ca678eb8d379f423');
/** The same weights converted to ONNX, in half precision. */
const PRINT_ONNX = at(
	'XDcobra/Nemotron-3.5-Parse-ONNX',
	'eea0b570d3536f8097c244fd25f7fadbd34ed0c5',
);

export const PAGE_MODELS: Readonly<Record<PageModelId, PageModel>> = {
	'page-reader': {
		repo: HANDWRITING,
		megabytes: 1400,
		store: 'htr-packs',
		files: {
			/** The folder of the browser packs: `<base><pack>/<graph>.onnx`. */
			modelBase: `${HANDWRITING_ROOT}onnx/web/`,
			packFolders: PACK_FOLDERS,
			tokenizerBase: HANDWRITING_ROOT,
			decodersBase: '/decoders/',
			encodersBase: '/encoders/',
		},
	},
	/** The model that the one for handwriting was trained from. Its graphs: tools/original-reader. */
	'print-reader': {
		repo: PRINT,
		megabytes: 1440,
		store: 'nemotron-parse',
		files: {
			modelBase: '',
			tokenizerBase: `${PRINT_ONNX}onnx/fp16/`,
			encodersBase: '/encoders/',
			own: {
				graphs: '/nemotron-parse/',
				files: {
					vision_encoder: {
						'vision_encoder.onnx_data': `${PRINT_ONNX}onnx/fp16/vision_encoder.onnx_data`,
						'patch_embed.onnx_data': `${PRINT_ONNX}onnx/fp16/patch_embed.onnx_data`,
						'pos_embed.npy': `${PRINT_ONNX}onnx/int8/pos_embed.npy`,
					},
					decoder_model_merged: {
						'decoder_model_merged.onnx_data': `${PRINT_ONNX}onnx/fp16/decoder_model_merged.onnx_data`,
					},
					draft: { 'model.safetensors': `${PRINT_ROOT}dflash2/model.safetensors` },
				},
				bfloat16: ['model.safetensors'],
				table: { file: 'decoder_model_merged.onnx_data', offset: 230_940_672, length: 148_504_576 },
			},
		},
		// The authors' own, both: generation_config.json of the repository.
		rule: { repetitionPenalty: 1.1, noRepeatNgram: 0, forcedEos: true, repetitionStop: 10 },
		maxNewTokens: 9000,
	},
};
