import {
	connect,
	expect,
	lines,
	numbers,
	openExample,
	openFiles,
	saveAs,
	test,
} from './fixtures.ts';
import { writeFile } from 'node:fs/promises';

test('a PDF opens with the text that it holds, which is searched, and compared with what a model reads', async ({
	page,
	server,
}, testInfo) => {
	await openExample(page, 1);
	const boxOf = () => numbers(page).first().boundingBox();
	const there = (await boxOf())!;
	const pdf = testInfo.outputPath('brev.pdf');
	await writeFile(pdf, (await saveAs(page, 'Searchable PDF')).content);

	await openFiles(page, pdf);
	await expect(page.getByText('The PDF’s own text is on 1 page')).toBeVisible();
	await expect(lines(page)).toHaveCount(17);
	await expect(lines(page).nth(0)).toContainText('Mommouth den 29/1882.');
	await expect(page.getByText('brev.pdf (the PDF’s own text)').first()).toBeVisible();
	// It stands where it stood when the PDF was made.
	await expect(async () => {
		const here = (await boxOf())!;
		expect(Math.abs(here.y - there.y)).toBeLessThan(25);
	}).toPass();

	const address = page.url();
	await page.goto('/search');
	await page.getByRole('searchbox', { name: 'Search in all volumes' }).fill('Mommouth');
	await expect(page.locator('[data-said]')).toHaveText(/2 volumes/);

	server.model = 'Gabriel/diffu-nemotron-parse-htr';
	server.answer = '<x_0.09><y_0.09>Monmouth den 29/1 1882.<x_0.97><y_0.97><class_Text>';
	await page.goto(address);
	await connect(page, server);
	await page.getByRole('button', { name: 'Read again', exact: true }).click();
	await expect(lines(page)).toHaveCount(1);
	await page.locator('[data-action=compare]').click();
	await expect(page.locator('[data-compared=apart]').first()).toBeVisible();
	await expect(page.getByText('brev.pdf (the PDF’s own text)').first()).toBeVisible();
});
