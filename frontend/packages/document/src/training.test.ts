import { describe, expect, it, vi } from 'vitest';
import { exportTraining, hasContentFor, previewPage } from './export.ts';
import { linePage, readerPage } from './fixtures.ts';
import type { Cut, PackedFile } from './formats/training.ts';
import type { Page, Rect } from './page.ts';

/** Two lines: the first one was corrected, and nobody has seen to the second. */
function corrected(name = 'page.jpg'): Page {
	const page = linePage();
	page.lines[1]!.edited = true;
	return { ...page, name };
}
/** A picture says which place it is of. */
const cut = async (_page: Page, places: readonly Rect[]) =>
	places.map(({ x, y, w, h }) => new Blob([`${x} ${y} ${w} ${h}`]));
/** What was handed over to be packed, and in which order. */
let packed: [name: string, text: string][] = [];
const pack = async (files: AsyncIterable<PackedFile>) => {
	packed = [];
	for await (const { name, data } of files) packed.push([name, await data.text()]);
	return new Blob(['packed']);
};

async function filesOf(
	pages: readonly Page[],
	more: { cut?: Cut; onPage?: (n: number) => void } = {},
) {
	const { bytes, name, type } = await exportTraining(pages, { name: 'Volym', cut, pack, ...more });
	expect(await bytes.text()).toBe('packed');
	const files = Object.fromEntries(packed);
	const { 'metadata.jsonl': list = '', ...pictures } = files;
	const rows = list
		.trimEnd()
		.split('\n')
		.filter(Boolean)
		.map((row) => JSON.parse(row));
	return { name, type, rows, pictures };
}
const textsOf = (page: Page) =>
	(previewPage(page, 'training') ?? '')
		.trimEnd()
		.split('\n')
		.filter(Boolean)
		.map((row) => JSON.parse(row).text);

describe('lines to train a model on', () => {
	it('are pictures, and a list that says what stands in each: an imagefolder', async () => {
		expect(await filesOf([corrected()])).toEqual({
			name: 'page.training.zip',
			type: 'application/zip',
			rows: [{ file_name: 'page-001.jpg', text: 'första raden', page: 'page.jpg' }],
			pictures: { 'page-001.jpg': '0 5 400 40' },
		});
	});
	it('are those that a person has corrected or checked, and no others', () => {
		const page = corrected();
		expect(textsOf(page)).toEqual(['första raden']);
		page.lines[0]!.checked = true;
		expect(textsOf(page)).toEqual(['första raden', 'andra raden']);
		// A word was replaced in the whole volume, and nobody has read the rest of the line.
		page.lines[1]!.partly = true;
		expect(textsOf(page)).toEqual(['andra raden']);
		expect(hasContentFor(page, 'training')).toBe(true);
		expect(hasContentFor(linePage(), 'training')).toBe(false);
	});
	it('are none whose place nobody has measured, no rows of a table, and none without text', () => {
		const reader = readerPage();
		for (const line of reader.lines) Object.assign(line, { checked: true, placed: true });
		expect(hasContentFor(reader, 'training')).toBe(false);
		for (const text of ['Mjöl\t12', ' ']) {
			const page = corrected();
			page.lines[1]!.text = text;
			expect(hasContentFor(page, 'training')).toBe(false);
		}
	});
	it('are together in one file for several pages, each with a name of its own', async () => {
		const pages = [corrected('a.jpg'), linePage(), corrected('A.png')];
		const done: number[] = [];
		const { name, rows, pictures } = await filesOf(pages, { onPage: (n) => done.push(n) });
		expect(name).toBe('Volym.training.zip');
		expect(rows.map(({ file_name, page }) => [file_name, page])).toEqual([
			['a-001.jpg', 'a.jpg'],
			['A-2-001.jpg', 'A.png'],
		]);
		expect(Object.keys(pictures)).toHaveLength(2);
		expect(done).toEqual([1, 2]);
	});
	it('are left out of the list too where the picture of their page is not there', async () => {
		const some = vi.fn(async (page: Page, places: readonly Rect[]) =>
			page.name === 'a.jpg' ? null : cut(page, places),
		);
		const { rows } = await filesOf([corrected('a.jpg'), corrected('b.jpg')], { cut: some });
		expect(rows.map(({ page }) => page)).toEqual(['b.jpg']);
	});
});
