/** Measures what models have read of a volume's pages against another text of each: the right one, where there is one. */
import {
	asRead,
	csvOf,
	inAll,
	measureText,
	pageName,
	type Amount,
	type Measured,
} from '@ra-atr/document';
import { brokeOff } from '#lib/engine/page-status.ts';
import { linesInOrder, type Content } from '#lib/library/content.ts';
import { library } from '#lib/library/library.svelte.ts';
import { textOn } from '#lib/library/versions.ts';
import { isOfRegions } from '#lib/reader-document.ts';
import { ownWords } from '#lib/text-names.ts';
import type { ImageDocument } from '#lib/types.ts';
import {
	countOf,
	isTruth,
	nameOf,
	readingOf,
	readingsOn,
	type PageTexts,
	type Source,
} from './texts.ts';

export interface MeasuredPage {
	page: ImageDocument;
	by: ReadonlyMap<Source, Measured>;
}

/** So long the window waits at most, in milliseconds. */
const AT_ONCE = 25;
/** The texts of so many scans are fetched together. */
const TOGETHER = 10;

/**
 * Whether all of the page was read: not a region of it only, nor till a person stopped it or the server was gone. That a
 * model has not come to the end by itself is a fault of its own.
 */
const isWhole = (text: Content): boolean => !isOfRegions(text) && !brokeOff(text);

/** The lines of a page's text from there; null where it is not of the whole page, or cannot be had any more. */
function linesOf(page: ImageDocument, source: Source, text: Content | null): string[] | null {
	if (!text || !isWhole(text)) return null;
	const lines = linesInOrder(text === page ? text : textOn(text, page));
	return lines.map(isTruth(source) ? ({ text }) => text : asRead);
}

/**
 * How far each reading is from the text that it is measured `against`, for each page that has one. Rejects with the reason
 * of the signal when that is given up. `onpage` hears now and then how many are done.
 */
export async function measurePages(
	pages: readonly PageTexts[],
	against: Source,
	{ signal, onpage }: { signal: AbortSignal; onpage: (done: number) => void },
): Promise<MeasuredPage[]> {
	const measured: MeasuredPage[] = [];
	const meant = pages.filter((page) => readingsOn(page, against).length > 0);
	const byScans = Map.groupBy(meant, ({ page }) => Math.floor(page.pageNumber / TOGETHER));
	let [done, began] = [0, performance.now()];
	for (const some of byScans.values()) {
		const textOf = await library.versionTexts(some.map(({ page }) => page));
		for (const its of some) {
			const { page, texts } = its;
			const linesFrom = (source: Source): string[] | null => {
				const version = texts.get(source);
				return linesOf(page, source, version ? textOf(page, version) : page);
			};
			const by = new Map<Source, Measured>();
			const other = linesFrom(against);
			for (const reading of other ? readingsOn(its, against) : []) {
				const lines = linesFrom(reading);
				if (lines) by.set(reading, measureText(lines, other!));
			}
			if (by.size > 0) measured.push({ page, by });
			done++;
			if (performance.now() - began > AT_ONCE) {
				onpage(done);
				await new Promise((resolve) => setTimeout(resolve));
				began = performance.now();
			}
			signal.throwIfAborted();
		}
	}
	return measured;
}

/**
 * The pages on which readings can be held against one another, and which ones: with one that has read not even half as many
 * as the first there would be hardly any left. A person tries a model on a page or two.
 */
export function commonOf(pages: readonly MeasuredPage[]): {
	pages: readonly MeasuredPage[];
	readings: Source[];
} {
	const counts = countOf(pages.map(({ by }) => by.keys()));
	const readings = counts.flatMap(({ source, pages }) =>
		2 * pages >= counts[0].pages ? source : [],
	);
	return { pages: pages.filter(({ by }) => readings.every((source) => by.has(source))), readings };
}

/** Whether it counts, too, that a line stands in another place, as in the usual error rates. */
interface Counting {
	isOrdered: boolean;
}

/** Which part of the text the reading has otherwise, from 0 to 1, or above that where it holds more than there is. */
export function shareOf(
	{ wrong, inOrder, of }: Measured,
	what: keyof Amount,
	{ isOrdered }: Counting,
): number {
	const amount = (isOrdered ? inOrder : wrong)[what];
	return of[what] > 0 ? amount / of[what] : Math.min(amount, 1);
}

/** A reading over all of the pages that it has. */
export const together = (pages: readonly MeasuredPage[], reading: Source): Measured =>
	inAll(pages.flatMap(({ by }) => by.get(reading) ?? []));

/** By how far a reading is off, or by the pages' numbers. A page that has no such reading comes last. */
export function sorted(
	pages: readonly MeasuredPage[],
	by: Source | 'page',
	{ isDown, ...counting }: { isDown: boolean } & Counting,
): MeasuredPage[] {
	if (by === 'page') return isDown ? pages.toReversed() : [...pages];
	const shares = new Map(
		pages.map((page) => {
			const its = page.by.get(by);
			return [page, its ? shareOf(its, 'letters', counting) : isDown ? -1 : Infinity];
		}),
	);
	return pages.toSorted((a, b) => (shares.get(a)! - shares.get(b)!) * (isDown ? -1 : 1));
}

/** The same columns where something is wrong and where it only differs: there are no error rates without ground truth. */
const COLUMNS = {
	wrong: ['wrong_characters', 'cer', 'wrong_words', 'wer'],
	apart: ['different_characters', 'characters_percent', 'different_words', 'words_percent'],
};

/** All of it for a spreadsheet: a row for each page and reading, with both ways to count. The rates are in percent. */
export function tableOf(
	pages: readonly MeasuredPage[],
	readings: readonly Source[],
	against: Source,
): string {
	const figures = ({ of, ...ways }: Measured, way: 'wrong' | 'inOrder'): number[] =>
		(['letters', 'words'] as const).flatMap((what) => {
			const share = shareOf({ of, ...ways }, what, { isOrdered: way === 'inOrder' });
			return [ways[way][what], Number((100 * share).toFixed(2))];
		});
	const all = [...readings, against];
	const rows = pages.flatMap(({ page, by }) =>
		readings.flatMap((reading) => {
			const its = by.get(reading);
			if (!its) return [];
			const { letters, words } = its.of;
			return [
				[
					page.pageNumber,
					page.part?.side,
					pageName(page),
					nameOf(reading, all),
					nameOf(against, all),
					letters,
					words,
					...figures(its, 'wrong'),
					...figures(its, 'inOrder'),
					ownWords(readingOf(reading)),
				],
			];
		}),
	);
	const isKnown = isTruth(against);
	const columns = COLUMNS[isKnown ? 'wrong' : 'apart'];
	const head = [
		'page',
		'side',
		'name',
		'reading',
		isKnown ? 'ground_truth' : 'compared_with',
	].concat(
		['characters', 'words'],
		columns,
		columns.map((column) => `${column}_in_order`),
		'prompt',
	);
	return csvOf([head, ...rows]);
}
