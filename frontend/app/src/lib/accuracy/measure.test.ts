// @vitest-environment node
import { partsOf } from '@ra-atr/document';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { FROM_FILES, originOf } from '#lib/library/versions.ts';
import { add, say } from './fixtures.ts';
import {
	commonOf,
	measurePages,
	shareOf,
	sorted,
	tableOf,
	together,
	type MeasuredPage,
} from './measure.ts';
import { CHECKED, textsIn, type Source } from './texts.ts';

const [LION, HTR] = ['Swedish Lion 2024', 'Swemotron-HTR'];
/** 41 characters, the blank between the lines among them. */
const RIGHT = ['Kära Syster, jag mår', 'väl och är nu hemma.'];

let volume: Volume;
beforeEach(() => {
	setLocale('en');
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	const pages = [1, 2, 3].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
	let now = 1;
	vi.spyOn(Date, 'now').mockImplementation(() => now++);
});

const measure = (against: Source, signal = new AbortController().signal, onpage = vi.fn()) =>
	measurePages(textsIn(volume), against, { signal, onpage });
/** Of each page, by its number, how many characters of each reading are wrong. */
const wrong = (pages: readonly MeasuredPage[]) =>
	pages.map(({ page, by }) => [
		page.pageNumber,
		Object.fromEntries([...by].map(([source, { wrong }]) => [source, wrong.letters])),
	]);

describe('a reading', () => {
	it('is measured on each page that has the text to measure against', async () => {
		const [first, second, third] = volume.pages;
		for (const page of [first, second]) add(page, { file: 'a.xml', lines: RIGHT });
		say(first, { model: HTR, lines: ['Kära Svster, jag mår', 'väl och är nu hemma.'] });
		add(first, { model: LION, lines: ['Kära Svster, jag mår', 'val och är nu hemma'] });
		say(second, { model: HTR, lines: RIGHT });
		say(third, { model: HTR, lines: ['a'] });
		expect(wrong(await measure(FROM_FILES))).toEqual([
			[1, { [HTR]: 1, [LION]: 3 }],
			[2, { [HTR]: 0 }],
		]);
	});

	it('counts as the model has left it, not as a person has made it right', async () => {
		const [page] = volume.pages;
		const lines = [
			{ text: RIGHT[0], read: 'Kära Svster, jag mår', edited: true },
			{ text: RIGHT[1], checked: true },
			// The model had passed over it.
			{ text: 'Upsala', edited: true },
		];
		say(page, { model: HTR, lines });
		expect(wrong(await measure(CHECKED))).toEqual([[1, { [HTR]: 1 + ' Upsala'.length }]]);
	});

	it('is left out where a person had only a region read, or stopped it', async () => {
		const [first, second, third] = volume.pages;
		for (const page of volume.pages) add(page, { file: 'a.xml', lines: RIGHT });
		say(first, { model: HTR, lines: ['Kära'], status: 'stopped' });
		say(second, { model: HTR, lines: ['Kära'] });
		second.reads![0].whole = false;
		second.groups[0].rect = { x: 0, y: 0, w: 100, h: 100 };
		// The model has not come to the end by itself.
		say(third, { model: HTR, lines: ['Kära'], status: 'incomplete' });
		expect(wrong(await measure(FROM_FILES))).toEqual([[3, { [HTR]: 41 - 4 }]]);
	});

	it('of a scan that was cut since counts on each page with what stands there', async () => {
		const [scan] = volume.pages;
		const at = (x: number) => ({ x, y: 100, w: 300, h: 30, confidence: 1 });
		const across = (left: string, right: string) => [
			{ text: left, bbox: at(100) },
			{ text: right, bbox: at(600) },
		];
		add(scan, { file: 'a.xml', lines: across('Kära', 'Syster') });
		say(scan, { model: HTR, lines: across('Kåra', 'Svstar') });
		add(scan, { model: LION, lines: across('Kära', 'Svster') });
		edits.arrange(scan, partsOf({ as: 'pages', turn: 0, at: 0.5 }, { width: 1000, height: 1000 }));
		expect(wrong(await measure(FROM_FILES))).toEqual([
			[1, { [HTR]: 1, [LION]: 0 }],
			[1, { [HTR]: 2, [LION]: 1 }],
		]);
	});

	it('is left out where its text is gone, as another window may have removed it', async () => {
		const [page] = volume.pages;
		say(page, { model: HTR, lines: RIGHT });
		const version = add(page, { file: 'a.xml', lines: RIGHT });
		page.versions!.push({ ...version, id: 'v-gone', models: [LION], made: undefined });
		expect(wrong(await measure(FROM_FILES))).toEqual([[1, { [HTR]: 0 }]]);
	});

	it('is given up when nobody wants to know any more', async () => {
		for (const page of volume.pages) {
			say(page, { model: HTR, lines: RIGHT });
			add(page, { file: 'a.xml', lines: RIGHT });
		}
		const leaving = new AbortController();
		const measured = measure(FROM_FILES, leaving.signal);
		leaving.abort(new Error('The dialog is closed'));
		await expect(measured).rejects.toThrow('The dialog is closed');
	});

	it('of many pages lets the window go on, and says how far it is', async () => {
		for (const page of volume.pages) {
			say(page, { model: HTR, lines: RIGHT });
			add(page, { file: 'a.xml', lines: RIGHT });
		}
		let now = 0;
		vi.spyOn(performance, 'now').mockImplementation(() => (now += 15));
		const onpage = vi.fn();
		await measure(FROM_FILES, undefined, onpage);
		expect(onpage.mock.calls).toEqual([[2]]);
	});
});

/** A page of which so many of a hundred characters are wrong; `inOrder`: where the order counts, too. */
function pageWith(n: number, wrong: Record<Source, number>, inOrder = wrong): MeasuredPage {
	const amount = (letters: number) => ({ letters, words: letters });
	const by = Object.entries(wrong).map(
		([source, letters]) =>
			[
				source,
				{ wrong: amount(letters), inOrder: amount(inOrder[source]), of: amount(100) },
			] as const,
	);
	return { page: volume.pages[n - 1], by: new Map(by) };
}

describe('the pages', () => {
	const numbers = (pages: readonly MeasuredPage[]) => pages.map(({ page }) => page.pageNumber);

	it('are sorted by a reading, those without one last, or by their numbers', () => {
		const pages = [pageWith(1, { [HTR]: 5, [LION]: 9 }), pageWith(2, { [HTR]: 7 })];
		pages.push(pageWith(3, { [HTR]: 6, [LION]: 12 }));
		const by = (what: Source, isDown: boolean) =>
			numbers(sorted(pages, what, { isDown, isOrdered: false }));
		expect([by(HTR, true), by(HTR, false)]).toEqual([
			[2, 3, 1],
			[1, 3, 2],
		]);
		expect([by(LION, true), by(LION, false)]).toEqual([
			[3, 1, 2],
			[1, 3, 2],
		]);
		expect([by('page', false), by('page', true)]).toEqual([
			[1, 2, 3],
			[3, 2, 1],
		]);
	});

	it('are sorted by what is shown: with the order of the lines, where that counts', () => {
		const pages = [
			pageWith(1, { [HTR]: 5 }, { [HTR]: 5 }),
			pageWith(2, { [HTR]: 3 }, { [HTR]: 9 }),
		];
		expect(numbers(sorted(pages, HTR, { isDown: true, isOrdered: false }))).toEqual([1, 2]);
		expect(numbers(sorted(pages, HTR, { isDown: true, isOrdered: true }))).toEqual([2, 1]);
	});

	it('make one figure, of those that the reading has', () => {
		const pages = [pageWith(1, { [HTR]: 5, [LION]: 9 }), pageWith(2, { [HTR]: 7 })];
		const share = (reading: Source) =>
			shareOf(together(pages, reading), 'letters', { isOrdered: false });
		expect([share(HTR), share(LION)]).toEqual([0.06, 0.09]);
	});
});

describe('the pages on which readings can be held against one another', () => {
	it('are those that all of them have', () => {
		const pages = [pageWith(1, { [HTR]: 5, [LION]: 9 }), pageWith(2, { [HTR]: 7 })];
		expect(commonOf(pages)).toEqual({ pages: [pages[0]], readings: [HTR, LION] });
		expect(commonOf([])).toEqual({ pages: [], readings: [] });
	});

	it('are as many still when a further model was tried on one', () => {
		const pages = [
			pageWith(1, { [HTR]: 5, [LION]: 9, Tridis: 20 }),
			pageWith(2, { [HTR]: 7, [LION]: 9 }),
			pageWith(3, { [HTR]: 7 }),
		];
		expect(commonOf(pages)).toEqual({ pages: pages.slice(0, 2), readings: [HTR, LION] });
	});
});

it('where there should be nothing, all that was read is wrong', () => {
	const none = { letters: 0, words: 0 };
	const read = { letters: 12, words: 2 };
	const share = (wrong: typeof none) =>
		shareOf({ wrong, inOrder: wrong, of: none }, 'letters', { isOrdered: false });
	expect([share(read), share(none)]).toEqual([1, 0]);
});

describe('the table for a spreadsheet', () => {
	const rows = (against: Source) =>
		tableOf([pageWith(2, { [HTR]: 5 }, { [HTR]: 8 })], [HTR, LION], against)
			.replace('\ufeff', '')
			.trim()
			.split('\r\n');

	it('says against which ground truth, with both ways to count', () => {
		expect(rows(FROM_FILES)).toEqual([
			'page,side,name,reading,ground_truth,characters,words,wrong_characters,cer,wrong_words,wer,wrong_characters_in_order,cer_in_order,wrong_words_in_order,wer_in_order,prompt',
			'2,,R1_00002.jpg,Swemotron-HTR,Imported transcriptions,100,100,5,5,5,5,8,8,8,8,',
		]);
	});

	it('has all that a person had a model asked, and names that tell the readings apart', () => {
		const alike = 'Läs sidan. Behåll långt s. Skriv av rad för rad, och lägg inget till. Skriv u ';
		const both = ['med båge.', 'utan båge.'].map((how) =>
			originOf({ models: [HTR], prompts: [{ words: alike + how }] }),
		);
		const [one, other] = both as [Source, Source];
		const [, first, second] = tableOf(
			[pageWith(2, { [one]: 5, [other]: 6 })],
			both,
			FROM_FILES,
		).split('\r\n');
		expect(first).toMatch(/· “… Skriv u med båge\.”,.*,"Läs sidan\. .* Skriv u med båge\."$/);
		expect(second).toMatch(/· “… Skriv u utan båge\.”,.*,"Läs sidan\. .* Skriv u utan båge\."$/);
	});

	it('speaks of no errors where there is none', () => {
		const [head, row] = rows(LION);
		expect(head).toMatch(/^page,side,name,reading,compared_with,/);
		expect(head).not.toMatch(/wrong|cer|wer|truth/);
		expect(row).toContain(`,${HTR},${LION},`);
	});
});
