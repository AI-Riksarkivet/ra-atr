/** Reads plain text: a blank line between two blocks, a tab between two cells of a table. */
import { plainName } from '../page.ts';
import { pageOf, type ReadBlock, type Transcription } from './blocks.ts';

/** Before each page of a volume that was written to one file: its name in brackets. */
const HEADING = /(?:^|\n\n\n)\[([^\]\n]+)\]\n(?=\n|$)/g;

export function readText(text: string): Transcription[] {
	const whole = text.replace(/\r\n?/g, '\n').trimEnd();
	const headings = [...whole.matchAll(HEADING)];
	const names = headings.map(([, name]) => name!);
	// A page can begin with a word in brackets, too.
	const isVolume =
		headings[0]?.index === 0 && (names.length > 1 || plainName(names[0]!) !== names[0]);
	const format = 'txt';
	if (!isVolume)
		return [{ format, picture: null, number: null, size: null, ...pageOf(blocksIn(whole)) }];
	return headings.map(({ index, 0: heading }, i) => ({
		format,
		picture: names[i]!,
		number: i + 1,
		size: null,
		...pageOf(blocksIn(whole.slice(index + heading.length, headings[i + 1]?.index))),
	}));
}

const blocksIn = (text: string): ReadBlock[] =>
	text.split(/\n[^\S\n]*(?:\n[^\S\n]*)+/).map((block) => {
		const rows = block.split('\n').filter((row) => row.trim() !== '');
		// The tab before a paragraph is none between two cells.
		const isTable =
			rows.every((row) => row.includes('\t')) && rows.some((row) => row.trim().includes('\t'));
		return {
			cls: isTable ? 'Table' : null,
			rect: null,
			model: null,
			lines: rows.map((row) => ({ text: row, place: null, confidence: null })),
		};
	});
