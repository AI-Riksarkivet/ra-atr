import { chosenLine, expect, lines, saveAs, test } from './fixtures.ts';

test('a first visit opens the letter, corrects it, finds the unsure lines and saves it, as the guide tells it', async ({
	page,
}) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'What do you want to read?' })).toBeVisible();
	await page.getByRole('link', { name: /^Letter, 1882/ }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Examples, Page 1');
	await expect(lines(page)).toHaveCount(17);

	await test.step('correct a word', async () => {
		await lines(page).nth(1).getByText('Ålstrade', { exact: true }).dblclick();
		await page.keyboard.type('Älskade');
		await page.keyboard.press('Enter');
		await expect(lines(page).nth(1)).toContainText('Älskade Systersamt Svåger');
	});

	await test.step('find the other mistakes', async () => {
		for (const number of [3, 4, 6, 1]) {
			await page.keyboard.press('k');
			await expect(chosenLine(page)).toHaveAccessibleName(new RegExp(`, line ${number}$`));
		}
		await page.keyboard.press('k');
		await expect(page.getByRole('region', { name: /^Notices/ })).toContainText('No unsure line');
	});

	await test.step('save it', async () => {
		const word = await saveAs(page, 'Word');
		expect(word.name).toMatch(/\.docx$/);
		const text = await saveAs(page, 'Plain text');
		expect(text.content.toString()).toContain('Älskade Systersamt Svåger');
	});

	await test.step('and find it again', async () => {
		await page.goto('/');
		await page.getByRole('link', { name: /^Letter, 1882/ }).click();
		await expect(lines(page).nth(1)).toContainText('Älskade Systersamt Svåger');
	});
});
