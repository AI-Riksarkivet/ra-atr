/**
 * The texts that the pages of a volume have, by where they are from: what models have read, or a program that nobody knows
 * where a PDF had it, what was loaded from files, and what a person has gone through line by line. Only the last two can be
 * ground truth, against which one sees what a model got wrong. What another model has read shows how far the two are apart,
 * and not which one is wrong.
 */
import { amountOf } from '#lib/amounts.ts';
import { isBare } from '#lib/engine/page-status.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import {
	aboutText,
	asReadOf,
	FROM_ARCHIVE,
	FROM_FILES,
	FROM_PDF,
	isCorrected,
	isHere,
	isWorkedOnSince,
	originOf,
	readersOf,
	textHere,
	type AnyText,
	type Origin,
} from '#lib/library/versions.ts';
import { promptInWords, textName, type AskedFor } from '#lib/text-names.ts';
import type { ImageDocument, TextVersion } from '#lib/types.ts';

/**
 * Where a text is from: its origin, or `CHECKED`. Where the same models have read the page again since, a tab follows and
 * how often: two runs of one model can be compared like two models.
 */
export type Source = Origin;

/** A person has corrected each line that a model read, or found it right. */
export const CHECKED: Source = '\n\n';

export interface PageTexts {
	page: ImageDocument;
	/** The text from each source; null: the one that stands on the page. */
	texts: ReadonlyMap<Source, TextVersion | null>;
}

/** Whether it can be ground truth: a person has brought it along as such, or has seen to every line of it. */
export const isTruth = (source: Source): boolean => source === FROM_FILES || source === CHECKED;

/** What has read the texts from there, and what it was asked. */
export const readingOf = (source: Source): AskedFor => readersOf(source.split('\t')[0]);

/**
 * What a source is called, and what a person had it asked, in short. `among`: those that it stands beside, from which it
 * is told apart.
 */
export function namesOf(
	source: Source,
	among: readonly Source[] = [],
): { name: string; asked: string | null } {
	if (source === FROM_FILES) return { name: t('accuracy.files'), asked: null };
	if (source === CHECKED) return { name: t('accuracy.checked'), asked: null };
	const read = readingOf(source);
	const [origin, since] = source.split('\t');
	const named = { [FROM_PDF]: t('accuracy.pdf'), [FROM_ARCHIVE]: t('version.archive') }[origin];
	const name = named ?? textName(read);
	return {
		name: since ? amountOf('accuracy.before', Number(since), { name }) : name,
		asked: promptInWords(read, among.map(readingOf)),
	};
}

/** Both in one. */
export function nameOf(source: Source, among?: readonly Source[]): string {
	const { name, asked } = namesOf(source, among);
	return [name, asked].filter(Boolean).join(' · ');
}

function textsOf(page: ImageDocument): Map<Source, TextVersion | null> {
	const all: { about: Omit<TextVersion, 'id'>; text: TextVersion | null }[] = library
		.versionsOf(page)
		.map((version) => ({ about: version, text: version }));
	// While the page is read, what stands on it is not whole.
	if (!isBare(page) && !library.isRead(page)) all.unshift({ about: aboutText(page), text: null });

	const texts = new Map<Source, TextVersion | null>();
	const readings: typeof all = [];
	// Of several that can be right it is the one that a person has put on the page, or else the last.
	for (const one of all) {
		const { lines, seen } = one.about;
		const isFile = originOf(one.about) === FROM_FILES;
		const truth = isFile ? FROM_FILES : lines > 0 && seen === lines ? CHECKED : null;
		if (truth !== null && !texts.has(truth)) texts.set(truth, one.text);
		if (!isFile) readings.push(one);
	}
	readings.sort((a, b) => (b.about.made?.at ?? 0) - (a.about.made?.at ?? 0));
	const runs = new Map<Origin, number>();
	for (const { about, text } of readings) {
		const origin = originOf(about);
		const since = runs.get(origin) ?? 0;
		texts.set(since > 0 ? `${origin}\t${since}` : origin, text);
		runs.set(origin, since + 1);
	}
	return texts;
}

/** The texts of each page of the volume, as they are now. */
export const textsIn = ({ pages }: Volume): PageTexts[] =>
	pages.map((page) => ({ page, texts: textsOf(page) }));

/** What on this page is measured against the text from there: what models have read, and not that text itself. */
export const readingsOn = ({ texts }: PageTexts, against: Source): Source[] =>
	texts.has(against)
		? [...texts.keys()].filter((source) => source !== against && !isTruth(source))
		: [];

/** On how many of the pages each of them is, first the one that is on the most. */
export function countOf(pages: readonly Iterable<Source>[]): { source: Source; pages: number }[] {
	const counts = new Map<Source, number>();
	for (const page of pages)
		for (const source of page) counts.set(source, (counts.get(source) ?? 0) + 1);
	return [...counts]
		.map(([source, pages]) => ({ source, pages }))
		.toSorted((a, b) => b.pages - a.pages);
}

/** Which texts something can be measured against, and on how many pages: first those that can be ground truth. */
export function yardsticksIn(pages: readonly PageTexts[]): { source: Source; pages: number }[] {
	const rank = (source: Source): number => (!isTruth(source) ? 2 : source === CHECKED ? 1 : 0);
	return countOf(
		pages.map((page) =>
			[...page.texts.keys()].filter((source) => readingsOn(page, source).length > 0),
		),
	).toSorted((a, b) => rank(a.source) - rank(b.source));
}

/**
 * The two texts that a figure is of: what was read, and what it is measured against. The one that is on the page stands at
 * the left, where it can be corrected; else what was read does. Null where the page has none from there.
 */
export function besideEachOther(
	{ page, texts }: PageTexts,
	against: Source,
	reading: Source,
): { own: AnyText; other: AnyText } | null {
	const [read, right] = [reading, against].map((source) => texts.get(source));
	if (read === undefined || right === undefined) return null;
	const here = textHere(page);
	const isChanged = read ? isWorkedOnSince(read) : isCorrected(page);
	const [what, truth] = [read ?? here, right ?? here];
	const measured = isChanged ? asReadOf(what) : what;
	if (isHere(truth)) return measured.id === truth.id ? null : { own: truth, other: measured };
	return { own: measured, other: truth };
}
