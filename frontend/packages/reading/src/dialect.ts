/**
 * A page as the page readers of this project write it: for each block its top-left corner, its text, its bottom-right
 * corner and its class. Ported from the code that the model's authors publish with it: the text after the prompt (as
 * `runs/htr/onnx/read_split.py` cleans it) and its split into blocks (the model folder's
 * `nemotron_parse.postprocessing.extract_classes_bboxes`).
 */
import { cleaned, NUMBER } from './cleaning.ts';
import type { Found } from './found.ts';

export const PROMPT =
	'</s><s><predict_bbox><predict_classes><output_markdown><predict_text_in_pic>';

/** read_split.py: the decoded text after the prompt, without `</s>`, `<s>`, `<pad>`. */
export function answerOf(decoded: string, prompt: string = PROMPT): string {
	const at = decoded.indexOf(prompt);
	const answer = at < 0 ? decoded : decoded.slice(at + prompt.length);
	return answer.replaceAll('</s>', '').replaceAll('<s>', '').replaceAll('<pad>', '');
}

/** Whether an answer, or the beginning of one, is written so. */
export const isDialect = (answer: string): boolean => /<x_\d/.test(answer);

/** markdown._RE_EXTRACT_CLASS_BBOX. */
const BLOCK = new RegExp(
	`<x_(${NUMBER})><y_(${NUMBER})>(.*?)<x_(${NUMBER})><y_(${NUMBER})><class_([^>]+)>`,
	'gs',
);
const OPEN_START = new RegExp(`<x_(${NUMBER})><y_(${NUMBER})>(.*)$`, 's');

/** postprocessing.extract_classes_bboxes: the answer's blocks, a last one that has not ended among them. */
export function dialectBlocks(answer: string): Found[] {
	const { text, placeOf } = cleaned(answer);
	const blocks: Found[] = [];
	const bodyAt = (body: string, at: number) => ({
		text: body,
		placeOf: (i: number) => placeOf(at + i),
	});
	let end = 0;
	for (const match of text.matchAll(BLOCK)) {
		const [all, x1, y1, body, x2, y2, cls] = match as unknown as [string, ...string[]];
		blocks.push({
			cls: cls!,
			box: [parseFloat(x1!), parseFloat(y1!), parseFloat(x2!), parseFloat(y2!)],
			isOpen: false,
			body: bodyAt(body!, match.index + `<x_${x1}><y_${y1}>`.length),
		});
		end = match.index + all.length;
	}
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
			isOpen: true,
			body: bodyAt(closing < 0 ? body : body.slice(0, closing), text.length - body.length),
		});
	}
	return blocks;
}
