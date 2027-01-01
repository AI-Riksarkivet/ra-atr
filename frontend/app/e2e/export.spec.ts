import { readFile, writeFile } from 'node:fs/promises';
import { unzip } from '../src/lib/library/zip.ts';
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

test('the lines of a page reader have a place in PAGE XML, called an estimate, also on a page that nobody has opened', async ({
	page,
}) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Export' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export' });
	await dialog.getByRole('group', { name: 'Format' }).getByText('PAGE XML').click();
	const shown = dialog.getByRole('region', { name: 'The beginning of the file' });
	await expect(shown).toContainText('comments="estimated place"');

	await page.goto('/viewer?volume=examples');
	const { content } = await saveAs(page, 'PAGE XML');
	const files = [...(await unzip(new Blob([new Uint8Array(content)]))).values()];
	expect(files.length).toBeGreaterThan(5);
	for (const file of files) expect(await file.text()).toContain('comments="estimated place"');
});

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
	await dialog.getByRole('button', { name: 'Save the file' }).click();
	await expect(dialog).toHaveCount(0);
	// It is remembered, as the format is.
	await page.reload();
	expect((await saveAs(page, 'Plain text')).content.toString()).toContain('Lumphandlanden');
});

test('the lines that a person has checked are saved as pictures with their text, to train a model on', async ({
	page,
}, testInfo) => {
	const line = (id: number, y: number, text: string) =>
		`<TextLine id="l${id}"><Coords points="300,${y} 1500,${y} 1500,${y + 90} 300,${y + 90}"/>
		<Baseline points="300,${y + 70} 1500,${y + 72}"/><TextEquiv><Unicode>${text}</Unicode></TextEquiv></TextLine>`;
	const text = testInfo.outputPath('letter-1882.xml');
	await writeFile(
		text,
		`<PcGts><Page imageFilename="letter-1882.jpg" imageWidth="1511" imageHeight="2413">
		<TextRegion id="r"><Coords points="300,400 1500,400 1500,700 300,700"/>
		${line(1, 400, 'Monmouth den 29')}${line(2, 550, 'Älskade Syster')}</TextRegion></Page></PcGts>`,
	);
	await openFiles(page, scan('letter-1882'), text);
	await expect(lines(page)).toHaveCount(2);
	// The baselines of the file are there again.
	expect((await saveAs(page, 'PAGE XML')).content.toString()).toContain(
		'<Baseline points="300,620 1500,622"/>',
	);

	const dialog = page.getByRole('dialog', { name: 'Export' });
	await page.getByRole('button', { name: 'Export' }).click();
	await dialog.getByRole('group', { name: 'Format' }).getByText('Training data').click();
	await expect(dialog.getByText('There is no line here that can be used.')).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Save the file' })).toBeDisabled();
	await page.keyboard.press('Escape');

	await page.getByRole('button', { name: 'Mark the page as checked' }).click();
	const { name, content } = await saveAs(page, 'Training data');
	expect(name).toBe('letter-1882.training.zip');
	// Two pictures, and the list of them.
	for (const file of ['letter-1882-001.jpg', 'letter-1882-002.jpg', 'metadata.jsonl'])
		expect(content.includes(file), file).toBe(true);
	// A JPEG says how high and how wide it is: 90 and 1200, as the lines are.
	expect(content.includes(Buffer.from([8, 0, 90, 4, 176]))).toBe(true);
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

test('a picture on the page stands in the Word file and beside the Markdown, and is left out if it is not wanted', async ({
	page,
}, testInfo) => {
	const region = (kind: string, id: string, [x, y, w, h]: number[], text = '') =>
		`<${kind} id="${id}"><Coords points="${x},${y} ${x! + w!},${y} ${x! + w!},${y! + h!} ${x},${y! + h!}"/>${text}</${kind}>`;
	const words = (id: string, text: string) =>
		`<TextLine id="${id}"><Coords points="300,1000 900,1000 900,1060 300,1060"/><TextEquiv><Unicode>${text}</Unicode></TextEquiv></TextLine>`;
	const text = testInfo.outputPath('letter-1882.xml');
	await writeFile(
		text,
		`<PcGts><Page imageFilename="letter-1882.jpg" imageWidth="1511" imageHeight="2413">
		${region('ImageRegion', 'i', [300, 400, 755, 500])}
		${region('TextRegion', 'r', [300, 1000, 600, 60], words('l', 'Monmouth den 29'))}</Page></PcGts>`,
	);
	await openFiles(page, scan('letter-1882'), text);
	await expect(lines(page)).toHaveCount(1);

	// What it shows is for a person to say, and it is a picture all the same.
	await page.getByRole('button', { name: /^More for 1 Picture/ }).click();
	await page.getByRole('menuitem', { name: 'Kind of region' }).click();
	await page.getByRole('menuitemradio', { name: 'Seal' }).click();
	await expect(page.getByRole('button', { name: /^More for 1 Seal/ })).toBeVisible();
	const { content: xml } = await saveAs(page, 'PAGE XML');
	expect(xml.toString()).toMatch(/<ImageRegion [^>]*type:Seal/);

	const inWord = await saveAs(page, 'Word');
	const files = await unzip(new Blob([new Uint8Array(inWord.content)]));
	const picture = files.get('word/media/picture1.jpeg')!;
	const bytes = new Uint8Array(await (await picture.blob()).arrayBuffer());
	expect(Array.from(bytes.slice(0, 2))).toEqual([0xff, 0xd8]);
	const size = await page.evaluate(async (all) => {
		const { width, height } = await createImageBitmap(new Blob([new Uint8Array(all)]));
		return width / height;
	}, Array.from(bytes));
	expect(size).toBeCloseTo(755 / 500, 1);

	const beside = await saveAs(page, 'Markdown');
	expect(beside.name).toMatch(/\.zip$/);
	const names = [...(await unzip(new Blob([new Uint8Array(beside.content)]))).keys()];
	expect(names).toEqual(['letter-1882.md', 'pictures/letter-1882-1.jpg']);

	await page.getByRole('button', { name: 'Export' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export' });
	const formats = dialog.getByRole('group', { name: 'Format' });
	const wanted = dialog.getByRole('switch', { name: 'With the pictures on the pages' });
	await formats.getByText('Plain text').click();
	await expect(wanted).toHaveCount(0);
	await formats.getByText('Word').click();
	await expect(dialog.locator('[data-export-picture] img')).toBeVisible();
	await wanted.click();
	await expect(dialog.locator('[data-export-picture]')).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Save the file' }).click();
	await expect(dialog).toHaveCount(0);
	// It is remembered, and for Markdown, too.
	const { name, content } = await saveAs(page, 'Markdown');
	expect(name).toMatch(/\.md$/);
	expect(content.toString()).not.toContain('![');
});
