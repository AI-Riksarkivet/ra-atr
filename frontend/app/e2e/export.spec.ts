import { expect, lines, openExample, openFiles, saveAs, test } from './fixtures.ts';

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
