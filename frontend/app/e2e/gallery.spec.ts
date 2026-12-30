import type { Page } from '@playwright/test';
import { connect, expect, openExample, test } from './fixtures.ts';

const tile = (page: Page, name: string) =>
	page.getByRole('link', { name: new RegExp(`^Page ${name} `) });

test('the gallery is used with the keyboard alone', async ({ page }) => {
	await page.goto('/viewer?volume=examples');
	await tile(page, '1').focus();
	await page.keyboard.press('ArrowRight');
	await expect(tile(page, '2 left')).toBeFocused();
	await page.keyboard.press('Space');
	await expect(page.getByRole('checkbox', { name: 'Select page 2 left' })).toBeChecked();
	await expect(page.getByText('1 selected')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('checkbox', { name: 'Select page 2 left' })).not.toBeChecked();
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Examples, Page 6');
});

test('a word is found in the whole volume, and leads to its page', async ({ page }) => {
	await page.goto('/viewer?volume=examples');
	await expect(page.getByRole('article')).toHaveCount(8);
	await page.getByRole('searchbox', { name: 'Page number or word' }).fill('zink');
	await expect(page.getByRole('article')).toHaveCount(2);
	await tile(page, '2 left').click();
	await expect(page.getByRole('searchbox', { name: 'Search the page' })).toHaveValue('zink');
});

test('pages that were selected are read one after the other, and no others', async ({
	page,
	server,
}) => {
	await openExample(page, 1);
	await connect(page, server);
	await page.goto('/viewer?volume=examples');
	await page.getByRole('checkbox', { name: 'Select page 1' }).check();
	await page.getByRole('checkbox', { name: 'Select page 3' }).check();
	await page.getByRole('button', { name: 'Read 2 again' }).click();
	await expect.poll(() => server.asked.length).toBe(2);
	await page.getByRole('searchbox', { name: 'Page number or word' }).fill('Oluf Pehrsson');
	await expect(page.getByRole('article')).toHaveCount(2);
	expect(server.asked).toHaveLength(2);
});
