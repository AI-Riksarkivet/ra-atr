/** What is made of a reading: the text that a model gets, and the pages that the app shows and that files hold. */
import {
	type Find,
	findsIn,
	type Line,
	type LineGroup,
	type LineWord,
	type Page,
	pageMarkdown,
	pageName,
	partsOfFind,
	type Point,
	similarIn,
	UNSURE_WORD,
	wordsAt,
} from '@ra-atr/document';
import { NO_PLACE, wordsIn } from '@ra-atr/reading';
import type { Reading, ReadLine, ReadPage, ReadWord } from './wire.ts';

/** What stands behind a word that the model was not sure of. */
const UNSURE = '[?]';

const pointsOf = (flat: readonly number[]): Point[] =>
	flat.flatMap((x, i) => (i % 2 === 0 ? { x, y: flat[i + 1]! } : []));

/** The words of a line, about where they stand: they are still to be laid on the page's ink. */
const wordsOf = (text: string, words: readonly ReadWord[], spot: ReadPage['spot']): LineWord[] =>
	wordsIn(text).map((word, i) => {
		const { certainty, near: [x, y, w, h] = [0, 0, 0, 0], looked } = words[i] ?? {};
		return {
			text: word,
			bbox: { x, y, w, h },
			certainty,
			...(spot && looked && { looked: { spot, at: new Float32Array(looked) } }),
		};
	});

/** The pages of a scan, as the app keeps them. */
export function pagesOf({ scan, model, pages }: Reading): Page[] {
	const size = { width: scan.width, height: scan.height };
	return pages.map((read): Page => {
		const lines: Line[] = [];
		const groups = read.blocks.map((block, i): LineGroup => {
			const place = block.box ?? NO_PLACE;
			const lineIds = block.lines.map(({ text, certainty = 0, words, box, polygon: outline }) => {
				const id = lines.length;
				const polygon = outline && pointsOf(outline);
				lines.push({
					id,
					text,
					confidence: certainty,
					complete: true,
					bbox: { ...(box ?? place), confidence: box ? certainty : 0, ...(polygon && { polygon }) },
					...(words && { words: wordsOf(text, words, read.spot) }),
				});
				return id;
			});
			return {
				id: `group-${i + 1}`,
				name: block.name ?? `${block.kind ?? 'Text'} ${i + 1}`,
				lineIds,
				collapsed: false,
				model,
				rect: block.box ?? undefined,
				blockClass: block.kind,
				// Whether its lines have no places of their own.
				reader: !block.lines.some(({ box }) => box),
			};
		});
		return {
			// The archive calls a picture so, and this is what the files are named after.
			name: scan.volume ? `${scan.name}.jpg` : scan.name,
			groups,
			lines,
			imageSize: { width: read.width, height: read.height },
			pageNumber: scan.volume?.scan,
			source: scan.picture,
			part: read.part && { ...read.part, scan: size, side: read.side },
		};
	});
}

const isUnsure = ({ certainty = 1 }: { certainty?: number | undefined } = {}): boolean =>
	certainty < UNSURE_WORD;

/** The line with a mark behind every word that the model was not sure of. */
export function marked({
	text,
	words,
}: {
	text: string;
	words?: readonly { certainty?: number | undefined }[] | undefined;
}): string {
	let at = 0;
	return text.replace(/\S+/g, (word) => (isUnsure(words?.[at++]) ? word + UNSURE : word));
}

const linesOf = (pages: readonly ReadPage[]): ReadLine[] =>
	pages.flatMap(({ blocks }) => blocks.flatMap(({ lines }) => lines));

/** What is to be said of how sure the model was. */
function certaintyOf(pages: readonly ReadPage[]): string {
	const lines = linesOf(pages);
	if (lines.length === 0) return '';
	const words = lines.flatMap(({ words }) => words ?? []);
	const percent = `${Math.round(UNSURE_WORD * 100)} %`;
	if (words.length === 0)
		return 'How sure the model was of its words is not known: this model server does not say it.';
	const unsure = words.filter(isUnsure).length;
	if (unsure === 0) return `The model was at least ${percent} sure of every word.`;
	return `${UNSURE} stands behind the words that the model itself was less than ${percent} sure of: ${unsure} of ${words.length}.`;
}

/** What a page is called where a model is told of it: by the archive's number of its scan, or the picture's name. */
export function nameOf({ scan: { name, volume }, pages }: Reading, page: number): string {
	const scan = volume ? `scan ${volume.scan}` : name;
	const { side } = pages[page]!;
	return side ? `the ${side} page of ${scan}` : scan;
}

/** To search for all of it at once. A model's own copy of the text has marks for doubts, and between a table's cells. */
export const queryOf = (find: readonly string[]): string =>
	find
		.flatMap((each) => each.replaceAll(UNSURE, '').split('|'))
		.map((each) => each.trim())
		.filter(Boolean)
		.join(' | ');

/** So many lines are told of each thing that was found, and so many of the words that stand there for it. */
const MOST_LINES = 12;
const MOST_WORDS = 4;
/** What these words are to it. */
const OTHERS = { respelled: 'other spellings', similar: 'similar words' } as const;
const HOW = ['respelled', 'similar'] as const;

const listed = (parts: readonly (string | number)[]): string =>
	parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

/** The words that a find lies in, as they stand on the page. */
const writtenOn = ({ lines }: Page, find: Find): string =>
	partsOfFind(find)
		.map(({ line, range: [from, to] }) => {
			const { text } = lines[line]!;
			const own = wordsAt(text).filter(([start, end]) => start < to && from < end);
			return text.slice(own[0]?.[0], own.at(-1)?.[1]);
		})
		.join(' ')
		// What follows it in its sentence is no part of it.
		.replace(/[.,;:!?]+$/, '');

/** In which lines what is searched for stands, and what of it does not. The user sees the numbers beside the text. */
export function foundIn(reading: Reading, pages: readonly Page[], find: readonly string[]): string {
	const places = find.map((each) => {
		const others = { respelled: new Set<string>(), similar: new Set<string>() };
		const where = pages.flatMap((page, i) => {
			const finds = findsIn(page, queryOf([each]));
			for (const find of finds) if (find.how) others[find.how].add(`“${writtenOn(page, find)}”`);
			const lines = [...new Set(finds.map(({ line }) => line + 1))];
			const more = lines.length - MOST_LINES;
			const told = more > 0 ? [...lines.slice(0, MOST_LINES), `${more} more`] : lines;
			const word = lines.length === 1 ? 'line' : 'lines';
			return told.length > 0 ? `${word} ${listed(told)} of ${nameOf(reading, i)}` : [];
		});
		const written = HOW.filter((how) => others[how].size > 0).map(
			(how) => `${OTHERS[how]}: ${listed([...others[how]].slice(0, MOST_WORDS))}`,
		);
		return { each, also: written.length > 0 ? ` (${written.join('; ')})` : '', where };
	});
	const found = places.filter(({ where }) => where.length > 0);
	const missing = places.filter(({ where }) => where.length === 0);
	/** The first of them that a similar word was not looked for in place of. */
	const looser = missing
		.map(({ each }) => similarIn(queryOf([each])))
		.find((it) => it?.isAsked === false);
	return [
		found.length > 0 &&
			`Found: ${found.map(({ each, also, where }) => `“${each}”${also} in ${listed(where)}`).join('; ')}.`,
		missing.length > 0 &&
			`Not in the text as it was read: ${missing.map(({ each }) => `“${each}”`).join(', ')}. Old spellings were looked for too, but a letter that was misread can hide a word${looser ? `: “${looser.otherwise}” finds similar words as well` : ''}.`,
	]
		.filter(Boolean)
		.join('\n');
}

/** Where the scan is from, and what has read it. */
function headOf({ scan: { name, volume }, model }: Reading): string {
	if (!volume) return `${name}. Read by ${model}.`;
	const { title, reference, date, scan } = volume;
	const about = [title, reference, date].filter(Boolean).join(', ');
	return `${about}. Scan ${scan} (${name}), read by ${model}.`;
}

/** A reading as a model gets it: what it is, what to make of it, and each page's text as Markdown. */
export function textOf(reading: Reading, find: readonly string[] = []): string {
	const { pages, notes } = reading;
	const shown = pagesOf({
		...reading,
		pages: pages.map((page) => ({
			...page,
			blocks: page.blocks.map((block) => ({
				...block,
				lines: block.lines.map((line) => ({ ...line, text: marked(line) })),
			})),
		})),
	});
	const texts = shown.map((page, i) => {
		const text = pageMarkdown(page) || '(The model found no text on it.)';
		const end = pages[i]!.isComplete
			? ''
			: '\n\n(It breaks off here: the model did not get to the end of the page.)';
		return `<page name="${pageName(page).replace(/\.jpg$/, '')}">\n${text}${end}\n</page>`;
	});
	const found = find.length > 0 && foundIn(reading, pagesOf(reading), find);
	const head = [headOf(reading), certaintyOf(pages), found, ...notes].filter(Boolean).join('\n');
	return [head, ...texts].join('\n\n');
}

/** How many words were read. */
export const wordCount = ({ pages }: Pick<Reading, 'pages'>): number =>
	linesOf(pages).reduce((sum, { text }) => sum + wordsIn(text).length, 0);
