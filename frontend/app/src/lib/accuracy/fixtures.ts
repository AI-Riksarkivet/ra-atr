/** Pages with texts from several sources, for the tests of this folder. */
import type { OwnPrompt } from '@ra-atr/reading';
import type { Content } from '#lib/library/content.ts';
import { contentOf } from '#lib/library/content.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Line, PageRead, TextVersion } from '#lib/types.ts';

interface Written {
	/** What stands in its lines, one under the other. */
	lines: readonly (string | Partial<Line>)[];
	/** The model that has read it, or the file that it was loaded from. */
	model?: string;
	/** What it was asked, where a person had chosen that. */
	prompt?: OwnPrompt;
	file?: string;
	/** It is the text that this file, a PDF, had of its own. */
	inPdf?: true;
	status?: PageRead['status'];
}

/** Later than all that were made before. */
let at = 0;

function textOf({ lines, model, prompt, file, inPdf, status = 'done' }: Written): Partial<Content> {
	const [id, readId] = ['group-1', 'read-1'];
	const rect = { x: 0, y: 0, w: 1000, h: 1000 };
	const read: PageRead = { id: readId, rect, whole: true, status, groupIds: [id] };
	return {
		groups: [
			{
				id,
				name: 'Text',
				lineIds: lines.map((_, i) => i),
				collapsed: false,
				...(model && { model, readId }),
			},
		],
		lines: lines.map((line, i) => ({
			id: i,
			text: '',
			bbox: { x: 100, y: 40 * i, w: 500, h: 30, confidence: 1 },
			confidence: 0.9,
			complete: true,
			...(typeof line === 'string' ? { text: line } : line),
		})),
		groupCounter: 1,
		lineCounter: lines.length,
		reads: model ? [{ ...read, ...(prompt && { prompt }) }] : undefined,
		made: { at: ++at, ...(file && { file }), ...(inPdf && { inPdf }) },
	};
}

/** Have the page say this. */
export const say = (page: ImageDocument, written: Written): void =>
	void Object.assign(page, textOf(written));

/** Have it as another one of the page's texts, made after those that it has. */
export const add = (page: ImageDocument, written: Written): TextVersion =>
	library.putVersion(page, { ...contentOf(page), ...textOf(written) })!;
