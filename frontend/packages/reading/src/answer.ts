/**
 * What a model wrote about a picture, by the blocks of the page. Models write a page in different ways, and the answer
 * itself shows which one it is: nobody has to say it, and a person may change what a model is asked.
 *
 * - The page readers of this project: a corner, the text, the other corner and the class (`dialect.ts`).
 * - Others that say where they read: a header for each block, and then its text (`headed.ts`), or an object in JSON
 *   (`json.ts`). In that form any other model is asked for it (`regions.ts`).
 * - All others: only the text (`plain.ts`).
 */
import type { Size } from '@ra-atr/document';
import { dialectBlocks, isDialect } from './dialect.ts';
import type { Box, Found } from './found.ts';
import { headedBlocks } from './headed.ts';
import { jsonBlocks } from './json.ts';
import { keptOf } from './loops.ts';
import type { Placed } from './marks.ts';
import { plainBlocks } from './plain.ts';
import { textLines } from './text.ts';

/** A block of a page. */
export interface Block extends Omit<Found, 'body'> {
	/** Its text, line by line; a row of a table is one, with a tab between its cells. */
	lines: string[];
}

/** Why an answer ended: the model was done, it had no more room or ran away, or somebody stopped it. */
export type Finish = 'stop' | 'length' | 'stopped';

/** What is known of an answer besides its text. */
export interface About {
	/** Unset while it is still being written. */
	finish?: Finish | undefined;
	/** The size of the picture that the model was given: some say in its pixels where a block stands. */
	size?: Size | undefined;
	/** The picture is a region of a page. Its text stands there, though the model does not say where. */
	isRegion?: boolean | undefined;
	/** The region is one table. */
	asTable?: boolean | undefined;
}

/** A block by its lines, each with where in the answer its characters stand: -1 for one that the model did not write. */
export interface Written extends Omit<Found, 'body'> {
	lines: Placed[];
}

const ALL: Box = [0, 0, 1, 1];

/** What the model thought before it answered, where the server does not keep that apart. */
const THOUGHT = /^[\s\S]*?<\/think(?:ing)?>/;
const THINKS = /^\s*<think/;

/** The blocks of a region: those without a place as one, over the whole of the picture. */
function together(blocks: readonly Found[], asTable?: boolean): Found[] {
	const [first] = blocks;
	if (!first) return [];
	if (blocks.some(({ box, start }) => box || start))
		return blocks.map((block) => (block.box || block.start ? block : { ...block, box: ALL }));
	const starts: number[] = [];
	let text = '';
	for (const { body } of blocks) {
		starts.push(text.length);
		text += `${body.text}\n`;
	}
	const placeOf = (at: number): number => {
		const i = starts.findLastIndex((start) => start <= at);
		return blocks[i]!.body.placeOf(at - starts[i]!);
	};
	const isAlike = blocks.every(({ cls }) => cls === first.cls);
	return [
		{
			cls: asTable ? 'Table' : isAlike ? first.cls : 'Text',
			box: ALL,
			isOpen: blocks.at(-1)!.isOpen,
			body: { text, placeOf },
		},
	];
}

/** With `\n` for whatever ends a line, as `\r\n` does on Windows. It is as long as it was. */
const withOneLineEnd = (answer: string): string =>
	answer.replace(/[\r\u2028\u2029]/g, (_, at: number) => (answer[at + 1] === '\n' ? ' ' : '\n'));

/** The blocks of an answer, and where in it their text stands. */
export function blocksIn(answer: string, about: About = {}): Written[] {
	const { finish, size, isRegion, asTable } = about;
	const isOpen = finish !== 'stop';
	const all = withOneLineEnd(finish === 'length' ? answer.slice(0, keptOf(answer)) : answer);
	const from = THOUGHT.exec(all)?.[0].length ?? 0;
	const kept = all.slice(from);
	if (isOpen && THINKS.test(kept)) return [];
	const found = isDialect(kept)
		? dialectBlocks(kept)
		: (jsonBlocks(kept, isOpen, size) ?? headedBlocks(kept, isOpen) ?? plainBlocks(kept, isOpen));
	return (isRegion ? together(found, asTable) : found).map(({ body, ...block }) => ({
		...block,
		lines: textLines(body.text, block.cls, block.isOpen).map(({ text, at }) => ({
			text,
			at: at.map((place) => (place < 0 ? place : from + body.placeOf(place))),
		})),
	}));
}

/** The blocks of an answer, one that the model is still writing or did not end the last. */
export const splitBlocks = (answer: string, about?: About): Block[] =>
	blocksIn(answer, about).map(({ lines, ...block }) => ({
		...block,
		lines: lines.map(({ text }) => text),
	}));

/** postprocessing.transform_bbox_to_original: a block's box in pixels of a width x height image. */
export function boxToPixels(
	box: Readonly<Box>,
	width: number,
	height: number,
): [number, number, number, number] {
	const [xa, xb] = box[0] <= box[2] ? [box[0], box[2]] : [box[2], box[0]];
	const [ya, yb] = box[1] <= box[3] ? [box[1], box[3]] : [box[3], box[1]];
	const clamp = (value: number, size: number) => Math.min(size, Math.max(0, value * size));
	return [clamp(xa, width), clamp(ya, height), clamp(xb, width), clamp(yb, height)];
}
