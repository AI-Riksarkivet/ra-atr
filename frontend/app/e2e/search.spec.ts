import type { Page } from '@playwright/test';
import { expect, lines, openExample, test } from './fixtures.ts';

const field = (page: Page) => page.getByRole('searchbox', { name: 'Search in all volumes' });
const found = (page: Page) => page.locator('[data-found-page]');

test('a search on the start page leads to the page that fits best, and back to what was found', async ({
	page,
}) => {
	await page.goto('/');
	await expect(field(page)).toBeVisible();
	await page.keyboard.press('/');
	await expect(field(page)).toBeFocused();
	await page.keyboard.type('Tobias Johanson');
	await expect(page.getByRole('heading', { name: /^\d pages? in 1 volume/ })).toBeVisible();
	await expect(found(page).first()).toContainText('den Tobias Johansson i huset');
	await expect(found(page).first().locator('mark').first()).toHaveText('Tobias');

	await found(page).first().click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Page 2');
	await expect(lines(page).first()).toContainText('den Tobias Johansson');
	await page.goBack();
	await expect(field(page)).toHaveValue('Tobias Johanson');
	await expect(found(page).first()).toContainText('den Tobias Johansson');
});

test('what fits nothing is said, and the volumes come back when the field is cleared', async ({
	page,
}) => {
	await page.goto('/');
	await field(page).fill('zeppelin');
	await expect(
		page.getByRole('heading', { name: 'Nothing in your volumes fits “zeppelin”' }),
	).toBeVisible();
	await field(page).fill('');
	await expect(page.getByRole('heading', { name: 'Try one of these' })).toBeVisible();
});

test('what a person has corrected is what is found', async ({ page }) => {
	await page.goto('/');
	await field(page).fill('"zeppelinare"');
	await expect(page.getByRole('heading', { name: /^Nothing/ })).toBeVisible();
	await openExample(page, 1);
	await lines(page).nth(1).click();
	await page.keyboard.press('e');
	await expect(page.getByRole('textbox', { name: 'Correct the line' })).toBeFocused();
	await page.keyboard.press('End');
	await page.keyboard.type(' zeppelinare');
	await page.keyboard.press('Enter');
	await page.getByRole('link', { name: 'Volumes' }).first().click();
	await field(page).fill('zeppelinare');
	await expect(found(page)).toHaveCount(1);
	await expect(found(page)).toContainText('zeppelinare');
});
