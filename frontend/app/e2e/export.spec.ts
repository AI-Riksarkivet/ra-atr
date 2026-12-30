import { readFile } from 'node:fs/promises';
import { connect, expect, lines, openExample, openFiles, saveAs, scan, test } from './fixtures.ts';

/** What a file of each format is called, and what is found in it. */
const FORMATS = [
	['Word', '.docx', 'PK'],
	['Searchable PDF', '.pdf', '%PDF'],
	['Plain text', '.txt', 'jag har ennu den stora gåfvan'],
	['Markdown', '.md', 'jag har ennu den stora gåfvan'],
	['Excel', '.xlsx', 'PK'],
	['Lines (CSV)', '.csv', 'jag har ennu den stora gåfvan'],
	['ALTO', '.alto.xml', '<alto'],
	['PAGE XML', '.page.xml', '<PcGts'],
	['hOCR', '.hocr', 'ocr_line'],
	['TEI', '.tei.xml', '<TEI'],
	['JSON', '.json', '"lines"'],
] as const;

for (const [format, ending, holds] of FORMATS) {
	test(`a page is saved as ${format}`, async ({ page }) => {
		await openExample(page, 1);
		const { name, content } = await saveAs(page, format);
		expect(name.endsWith(ending), name).toBe(true);
		expect(content.toString()).toContain(holds);
	});
}

test('a word that is cut over two lines is joined in the file if asked for, and only a format that can have it so asks', async ({
	page,
}) => {
	await openExample(page, 2);
	await page.getByRole('button', { name: 'Export' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export' });
	const formats = dialog.getByRole('group', { name: 'Format' });
	const join = dialog.getByRole('switch', { name: 'Join words cut at the end of a line' });
	await formats.getByText('JSON').click();
	await expect(join).toHaveCount(0);
	await formats.getByText('Plain text').click();
	const file = dialog.getByRole('region', { name: 'The beginning of the file' });
	await expect(file).toContainText('Lumphandlan¬');
	await join.click();
	await expect(file).toContainText('Lumphandlanden');
	await page.keyboard.press('Escape');
	const { content } = await saveAs(page, 'Plain text');
	expect(content.toString()).toContain('Lumphandlan¬');
	// It is remembered from the file that was saved last.
	await page.getByRole('button', { name: 'Export' }).click();
	await join.click();
	await dialog.getByRole('button', { name: 'Save the file' }).click();
	await expect(dialog).toHaveCount(0);
	await page.reload();
	expect((await saveAs(page, 'Plain text')).content.toString()).toContain('Lumphandlanden');
});

test('a volume that was saved is opened in another browser with its corrections', async ({
	page,
	browser,
}, testInfo) => {
	await openExample(page, 1);
	await lines(page).nth(1).getByText('Ålstrade', { exact: true }).dblclick();
	await page.keyboard.type('Älskade');
	await page.keyboard.press('Enter');
	await page.getByRole('button', { name: 'Export' }).click();
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Save the whole volume' }).click();
	const file = testInfo.outputPath('volume.ra-atr');
	await (await download).saveAs(file);

	const elsewhere = await browser.newContext();
	const there = await elsewhere.newPage();
	await openFiles(there, file);
	await there.getByRole('link', { name: /^Page 1 / }).click();
	await expect(lines(there).nth(1)).toContainText('Älskade Systersamt Svåger');
	await elsewhere.close();
});

test('the pages that are unread are read first where that is asked for, and the file comes by itself', async ({
	page,
	server,
}, testInfo) => {
	await openFiles(page, scan('letter-1882'), scan('moving-certificate-1773'));
	await connect(page, server);
	await page.getByRole('button', { name: 'Export' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export' });
	// Nothing is read yet: there is nothing else to save.
	await expect(dialog.getByRole('switch', { name: 'Read the 2 unread pages first' })).toBeChecked();
	await dialog.getByRole('group', { name: 'Format' }).getByText('Plain text').click();
	const download = page.waitForEvent('download');
	await dialog.getByRole('button', { name: 'Read and save' }).click();
	await expect(page.getByText('The file is saved when the reading is done')).toBeVisible();
	const file = testInfo.outputPath('both.txt');
	await (await download).saveAs(file);
	expect(server.asked).toHaveLength(2);
	expect((await readFile(file, 'utf8')).match(/A letter/g)).toHaveLength(2);

	// All is read now.
	await page.getByRole('button', { name: 'Export' }).click();
	await expect(dialog.getByRole('switch', { name: /first$/ })).toHaveCount(0);
});

test('a reading that is stopped saves no file', async ({ page, server }) => {
	server.pause = 400;
	await openFiles(page, scan('letter-1882'), scan('moving-certificate-1773'));
	await connect(page, server);
	const files: unknown[] = [];
	page.on('download', (file) => files.push(file));
	await page.getByRole('button', { name: 'Export' }).click();
	await page.getByRole('button', { name: 'Read and save' }).click();
	await expect.poll(() => server.asked.length).toBeGreaterThan(0);
	await page.getByRole('button', { name: /^Stop/ }).first().click();
	await expect(page.getByText('so no file was saved')).toBeVisible();
	expect(files).toEqual([]);
});
