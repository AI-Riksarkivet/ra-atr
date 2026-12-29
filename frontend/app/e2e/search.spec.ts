import type { Page } from '@playwright/test';
import { expect, lines, openExample, openFiles, scan, test } from './fixtures.ts';

const field = (page: Page) => page.getByRole('searchbox', { name: 'Search in all volumes' });
const found = (page: Page) => page.locator('[data-found-page]');
const amount = (page: Page) => page.getByRole('search').getByRole('status');

test('a search through all volumes leads to the page that fits best, and back to what was found', async ({
	page,
}) => {
	await page.goto('/');
	await page.getByRole('link', { name: 'Search' }).click();
	await expect(field(page)).toBeFocused();
	await page.keyboard.type('Tobias Johanson');
	await expect(amount(page)).toHaveText(/^\d pages? in 1 volume/);
	await expect(found(page).first()).toContainText('den Tobias Johansson i huset');
	await expect(found(page).first().locator('mark').first()).toHaveText('Tobias');

	await found(page).first().click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Page 2');
	await expect(lines(page).first()).toContainText('den Tobias Johansson');
	await page.goBack();
	await expect(field(page)).toHaveValue('Tobias Johanson');
	await expect(found(page).first()).toContainText('den Tobias Johansson');
});

test('what fits nothing is said', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('zeppelin');
	await expect(amount(page)).toHaveText('Nothing in your volumes fits “zeppelin”');
	await field(page).fill('');
	await expect(amount(page)).toBeEmpty();
});

test('one volume alone can be searched', async ({ page }) => {
	await openFiles(page, scan('royal-letter'));
	await page.goto('/search');
	await field(page).fill('Johansson');
	await expect(found(page)).not.toHaveCount(0);
	await page.getByRole('combobox', { name: 'Where to search' }).click();
	await page.getByRole('option', { name: 'royal-letter.jpg' }).click();
	await expect(found(page)).toHaveCount(0);
});

test('what a person has corrected is what is found', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('"zeppelinare"');
	await expect(amount(page)).toHaveText(/^Nothing/);
	await openExample(page, 1);
	await lines(page).nth(1).click();
	await page.keyboard.press('e');
	await expect(page.getByRole('textbox', { name: 'Correct the line' })).toBeFocused();
	await page.keyboard.press('End');
	await page.keyboard.type(' zeppelinare');
	await page.keyboard.press('Enter');
	await page.getByRole('link', { name: 'Search' }).click();
	await field(page).fill('zeppelinare');
	await expect(found(page)).toHaveCount(1);
	await expect(found(page)).toContainText('zeppelinare');
});
