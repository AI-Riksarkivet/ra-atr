/**
 * The reader's answer: the text after the prompt (as `runs/htr/onnx/read_split.py` cleans it) and its split into
 * blocks with class, box and text (the model folder's `nemotron_parse.postprocessing.extract_classes_bboxes`).
 */

export const PROMPT = '</s><s><predict_bbox><predict_classes><output_markdown><predict_text_in_pic>';

export interface Block {
	/** The predicted class (Text, Title, Table, ...); null while the block is still being written. */
	cls: string | null;
	/** [x1, y1, x2, y2] as fractions of the page's content; null while the block is still being written. */
	box: [number, number, number, number] | null;
	/** The top-left corner of a block that is still being written. */
	start?: [number, number];
	text: string;
}

/** read_split.py: the decoded text after the prompt, without `</s>`, `<s>`, `<pad>`. */
export function answerOf(decoded: string, prompt: string = PROMPT): string {
	const at = decoded.indexOf(prompt);
	const answer = at < 0 ? decoded : decoded.slice(at + prompt.length);
	return answer.replaceAll('</s>', '').replaceAll('<s>', '').replaceAll('<pad>', '');
}

const NUMBER = String.raw`\d+(?:\.\d+)?`;
const START = `<x_${NUMBER}><y_${NUMBER}>`;
/** text_cleanup.PREFIX. */
const EMPTY_PREFIX = new RegExp(String.raw`^[ \t]*${START}<class_[A-Za-z][A-Za-z_-]*>\s*(?=${START})`, 'gm');
/** text_cleanup.BLOCK. */
const LOOSE_BLOCK = /<x_([\d.]+)><y_([\d.]+)>(.*?)<x_([\d.]+)><y_([\d.]+)><class_([^>]+)>/gs;
/** markdown._RE_EXTRACT_CLASS_BBOX. */
const BLOCK = new RegExp(
	`<x_(${NUMBER})><y_(${NUMBER})>(.*?)<x_(${NUMBER})><y_(${NUMBER})><class_([^>]+)>`,
	'gs',
);
const OPEN_START = new RegExp(`<x_(${NUMBER})><y_(${NUMBER})>(.*)$`, 's');

/** postprocessing.clean_raw_output: an empty leading element repaired, exact repeats of an element dropped. */
export function cleanRawOutput(raw: string): string {
	let text = raw;
	if (!text.includes('```') && !/<class_(?:Code|Formula)>/.test(text)) text = text.replace(EMPTY_PREFIX, '');
	const seen = new Set<string>();
	return text.replace(
		LOOSE_BLOCK,
		(all: string, x1: string, y1: string, body: string, x2: string, y2: string, cls: string) => {
			const identity = JSON.stringify([
				cls,
				parseFloat(x1),
				parseFloat(y1),
				parseFloat(x2),
				parseFloat(y2),
				body,
			]);
			if (seen.has(identity)) return '';
			seen.add(identity);
			return all;
		},
	);
}

/**
 * postprocessing.extract_classes_bboxes: the answer's blocks. With `open`, a last block that has started but not
 * ended yet is added with `cls` and `box` null (for the text while it streams).
 */
export function splitBlocks(raw: string, { open = false }: { open?: boolean } = {}): Block[] {
	const text = cleanRawOutput(raw);
	const blocks: Block[] = [];
	let end = 0;
	for (const match of text.matchAll(BLOCK)) {
		const [all, x1, y1, body, x2, y2, cls] = match as unknown as [string, ...string[]];
		blocks.push({
			cls: cls!,
			box: [parseFloat(x1!), parseFloat(y1!), parseFloat(x2!), parseFloat(y2!)],
			text: body!,
		});
		end = match.index + all.length;
	}
	if (open) {
		// The block that has started: its text runs to the end, or to its closing corner while the class token is
		// still to come (else that corner would show as a new, empty block for a moment).
		const rest = text.slice(end).match(OPEN_START);
		if (rest) {
			const body = rest[3]!;
			const closing = body.indexOf('<x_');
			blocks.push({
				cls: null,
				box: null,
				start: [parseFloat(rest[1]!), parseFloat(rest[2]!)],
				text: closing < 0 ? body : body.slice(0, closing),
			});
		}
	}
	return blocks;
}

/** postprocessing.transform_bbox_to_original: a block's box in pixels of a width x height image. */
export function boxToPixels(
	box: readonly [number, number, number, number],
	width: number,
	height: number,
): [number, number, number, number] {
	const [xa, xb] = box[0] <= box[2] ? [box[0], box[2]] : [box[2], box[0]];
	const [ya, yb] = box[1] <= box[3] ? [box[1], box[3]] : [box[3], box[1]];
	const clamp = (value: number, size: number) => Math.min(size, Math.max(0, value * size));
	return [clamp(xa, width), clamp(ya, height), clamp(xb, width), clamp(yb, height)];
}
