/**
 * Where the page reader's files come from.
 *
 * The packs table in reader/types.ts hard-codes the size of every file, so the model repository is read
 * at one pinned revision: the revision and that table move together.
 */
import type { PackName } from './reader/types';

export const READER_REPO = 'Gabriel/diffu-nemotron-parse-htr';
export const READER_REVISION = '894043daec2b2d27270f0777138d9c083208149f';

const ROOT = `https://huggingface.co/${READER_REPO}/resolve/${READER_REVISION}/`;

/** The folder of the browser packs: `<base><pack>/<graph>.onnx`. */
export const READER_MODEL_BASE = `${ROOT}onnx/web/`;
/** The CPU pack sits beside the browser packs on the repository. */
export const READER_PACK_FOLDERS: Partial<Record<PackName, string>> = { fp16: '../fp16' };
/** tokenizer.json and tokenizer_config.json. */
export const READER_TOKENIZER_BASE = ROOT;

/** The download of the default pack, for the start screen. */
export const READER_TOTAL_SIZE = '~1.4 GB';
