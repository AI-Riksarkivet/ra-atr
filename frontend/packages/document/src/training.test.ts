import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { exportPages, hasContentFor, previewPage, type ExportOptions } from './export.ts';
import { linePage, readerPage } from './fixtures.ts';
import type { Page, Rect } from './page.ts';

const NOW = new Date('2026-12-31T10:00:00Z');
/** Two lines: the first one was corrected, and nobody has seen to the second. */
function corrected(name = 'page.jpg'): Page {
	const page = linePage();
	page.lines[1]!.edited = true;
	return { ...page, name };
}
/** A picture says which place it is of. */
const cut = async (_page: Page, places: readonly Rect[]) =>
	places.map(({ x, y, w, h }) => new TextEncoder().encode(`${x} ${y} ${w} ${h}`));
const options: ExportOptions = { format: 'training', name: 'Volym', now: NOW, cut };

async function filesOf(pages: readonly Page[], more: Partial<ExportOptions> = {}) {
	const { bytes, name, type } = await exportPages(pages, { ...options, ...more });
	const files = Object.fromEntries(
		Object.entries(unzipSync(bytes)).map(([name, file]) => [name, new TextDecoder().decode(file)]),
	);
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
		for (const line of reader.lines) line.checked = true;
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
