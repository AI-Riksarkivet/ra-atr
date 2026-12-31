import { describe, expect, it } from 'vitest';
import type { Line } from './page.ts';
import {
	hasWordOf,
	linesThatFit,
	passagesOf,
	questionOf,
	Ranking,
	readyPage,
	type Fit,
} from './ranking.ts';

const bbox = { x: 0, y: 0, w: 10, h: 10, confidence: 1 };
const pageOf = (...texts: string[]) => {
	const lines = texts.map((text, id) => ({ id, bbox, text })) as unknown as Line[];
	return { lines, groups: [{ id: 'g', name: 'g', lineIds: lines.map(({ id }) => id) }] as never };
};

/** `all`: the pages that say how rare a word is, where they are more than those that are searched. */
function ask(
	query: string,
	pages: readonly ReturnType<typeof pageOf>[],
	all: readonly ReturnType<typeof pageOf>[] = [],
) {
	const question = questionOf(query);
	const ranking = new Ranking(question);
	for (const page of all) ranking.know(readyPage(page));
	for (const page of pages) ranking.add(readyPage(page));
	const marked = ({ page, lines }: Fit): string[] =>
		linesThatFit(pages[page]!, lines, ranking.telling(question)).flatMap(({ text, ranges }) =>
			ranges.map(([from, to]) => text.slice(from, to)),
		);
	return { fits: ranking.fits(), marked };
}

const PRIEST = pageOf('Presten Allvin blef af domkapitlet i', 'Wexiö inkallad till skrapa');
const HORSE = pageOf('Bonden Michel har sålt en häst och', 'behållit penningarne för sig');
const FLAT = pageOf('Två rum en trappa upp och en', 'jernkamin mot årlig hyra');

describe('which pages fit a question', () => {
	it('has the page first that has most of its words, whatever their spelling', () => {
		const { fits, marked } = ask('Växjö domkapitel', [HORSE, PRIEST, FLAT]);
		expect(fits.map(({ page }) => page)).toEqual([1]);
		expect(marked(fits[0]!).toSorted()).toEqual(['Wexiö', 'domkapitlet']);
	});

	it('finds a word in which a letter was misread', () => {
		const misread = pageOf('Hustrun Anna Pcttersson från Linköping');
		const { fits, marked } = ask('Pettersson', [HORSE, misread]);
		expect(fits.map(({ page }) => page)).toEqual([1]);
		expect(marked(fits[0]!)).toEqual(['Pcttersson']);
	});

	it('has a rare word count for more than one that is everywhere', () => {
		const { fits, marked } = ask('en häst', [FLAT, HORSE, FLAT, FLAT]);
		expect(fits[0]!.page).toBe(1);
		expect(marked(fits[0]!)).toEqual(['häst']);
	});

	it('has a small word say as little among a few of the pages as it does among all', () => {
		const af = Array.from({ length: 20 }, (_, i) => pageOf(`Den ${i} blef af honom`, 'sagdt'));
		const few = [af[3]!, FLAT];
		// Where only these are known, "af" is a rare word.
		const alone = ask('stöld af metall', few);
		expect(alone.marked(alone.fits[0]!)).toEqual(['af']);
		const { fits, marked } = ask('stöld af metall', few, [...af, FLAT, HORSE]);
		expect(fits.flatMap(marked)).toEqual([]);
	});

	it('has nothing for what is nowhere, for no words, and among no pages', () => {
		expect(ask('zeppelin', [HORSE, PRIEST]).fits).toEqual([]);
		expect(ask(' ?! ', [HORSE]).fits).toEqual([]);
		expect(ask('häst', []).fits).toEqual([]);
		expect(ask('häst', [pageOf()]).fits).toEqual([]);
	});

	it('takes a word that is broken between two lines for one, and marks both of its parts', () => {
		const { fits, marked } = ask('Johansson', [
			HORSE,
			pageOf('sålt till Johans¬', 'son i Majorna'),
		]);
		expect(fits.map(({ page }) => page)).toEqual([1]);
		expect(marked(fits[0]!)).toEqual(['Johans', 'son']);
	});
});

describe('a page made ready', () => {
	it('has a word of the question also in another spelling and in a longer word, but not a similar one', () => {
		const page = readyPage(pageOf('wid Qwarnen i Wexiö', 'then gamle Mätharen'));
		const has = (query: string) => hasWordOf(page, questionOf(query));
		expect(has('kvarn')).toBe(true);
		expect(has('Växjö')).toBe(true);
		expect(has('stulen kvarn')).toBe(true);
		expect(has('metal')).toBe(false);
	});

	it('is cut into passages at the ends of lines, and every line is in one of them', () => {
		const texts = Array.from({ length: 40 }, (_, i) => `rad ${i} med några ord till häst`);
		const { passages, text } = readyPage(pageOf(...texts));
		expect(passages.length).toBeGreaterThan(3);
		expect(passages.flatMap(({ lines }) => lines)).toEqual(texts.map((_, i) => i));
		for (const { from } of passages) expect(text.slice(from, from + 5)).toBe(' rad ');
	});

	it('leads to the passage that fits, and not to the beginning of the page', () => {
		const texts = Array.from({ length: 40 }, (_, i) =>
			i === 30 ? 'en stulen häst' : `om skatt och ränta ${i}`,
		);
		const { fits } = ask('stulen häst', [FLAT, pageOf(...texts)]);
		expect(fits[0]!.lines).toContain(30);
		expect(fits[0]!.lines).not.toContain(0);
	});
});

describe('the passages of a page', () => {
	it('have their own words and lines, with a word that is broken between two lines as one', () => {
		const long = Array.from({ length: 9 }, (_, i) => `rad ${i} med några ord till och`);
		const passages = passagesOf(pageOf(...long, 'han var i Lin-', 'köping'));
		expect(passages.flatMap(({ lines }) => lines)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		expect(passages[0]!.text).toMatch(/^rad 0 med några ord till och rad 1 /);
		expect(passages.at(-1)!.text).toContain('Linköping');
	});

	it('are of one region each, and none of one without text', () => {
		const page = pageOf('Två rum', 'en häst');
		const groups = [{ lineIds: [1] }, { lineIds: [] }, { lineIds: [0] }] as never;
		expect(passagesOf({ ...page, groups }).map(({ text }) => text)).toEqual(['en häst', 'Två rum']);
	});
});
