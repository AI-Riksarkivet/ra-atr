import type { Page } from '@playwright/test';
import { expect, lines, openExample, openFiles, scan, test } from './fixtures.ts';

const field = (page: Page) => page.getByRole('searchbox', { name: 'Search in all volumes' });
const found = (page: Page) => page.locator('[data-found-page]');
const beside = (page: Page) => page.getByRole('region', { name: 'The page that was found' });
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

	await beside(page).getByRole('button', { name: 'Open the page' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Page 2');
	await expect(lines(page).first()).toContainText('den Tobias Johansson');
	const trail = page.getByRole('navigation', { name: 'Where you are' });
	// The path says where the page belongs, and the way back stands beside it.
	await expect(trail).toContainText(/Volumes.*Examples.*Page 2/);
	await page.getByRole('link', { name: 'Back to results' }).click();
	await expect(field(page)).toHaveValue('Tobias Johanson');
	await expect(found(page).first()).toContainText('den Tobias Johansson');
});

test('the way back to the results goes once the person is among the volumes', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('Johansson');
	await beside(page).getByRole('button', { name: 'Open the page' }).click();
	const back = page.getByRole('link', { name: 'Back to results' });
	await expect(back).toBeVisible();
	await page.getByRole('link', { name: 'Volumes', exact: true }).click();
	await expect(back).toHaveCount(0);
	await openExample(page, 2);
	await expect(back).toHaveCount(0);
});

test('the page that is chosen in the list is shown beside it', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('Johansson smedja');
	await expect(found(page)).toHaveCount(2);
	// The best one at once, and the arrows go on to the next.
	await expect(found(page).first()).toHaveAttribute('aria-current', 'true');
	await expect(beside(page).getByRole('heading')).toContainText('Page 2 left');
	await found(page).first().click();
	await page.keyboard.press('ArrowDown');
	await expect(found(page).nth(1)).toBeFocused();
	await expect(beside(page).getByRole('heading')).toContainText('Page 2 right');
	await found(page).nth(1).dblclick();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Page 2 right');
	await page.goBack();
	// The one that was looked at is still chosen, until something else is searched for.
	await expect(found(page).nth(1)).toHaveAttribute('aria-current', 'true');
	await field(page).fill('Johansson');
	await expect(found(page).first()).toHaveAttribute('aria-current', 'true');
});

test('what fits nothing is said', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('zeppelin');
	await expect(amount(page)).toHaveText('Nothing in your volumes fits “zeppelin”');
	await field(page).fill('');
	await expect(amount(page)).toBeEmpty();
});

test('the filter alone lists the pages, as with the people that are tagged on them', async ({
	page,
}) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await lines(page).first().locator('[data-word="0"]').first().click();
	await page
		.getByRole('group', { name: 'Tags', exact: true })
		.getByRole('button', { name: 'Place' })
		.click();
	await page.getByRole('link', { name: 'Search' }).click();
	const places = page.locator('[data-tag-chips]').getByRole('button');
	await expect(places).toHaveText(/Place\s*1/);
	await places.click();
	await expect(found(page)).toHaveCount(1);
	await expect(found(page).locator('mark')).toHaveText('Mommouth');
	await expect(beside(page).getByRole('heading')).toContainText('Page 1');
	// With a word, only what is in those lines is found.
	await field(page).fill('Johansson');
	await expect(found(page)).toHaveCount(0);
	await field(page).fill('');
	await page.getByRole('button', { name: 'Show all' }).click();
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

test('a filter searches only what it asks for', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('Johansson smedja');
	await expect(found(page)).toHaveCount(2);
	// The model was sure of these lines.
	const unsure = page.getByRole('button', { name: /^Unsure/ });
	await unsure.click();
	await expect(amount(page)).toHaveText(/^Nothing/);
	await page.getByRole('button', { name: 'Show all' }).click();
	await expect(found(page)).toHaveCount(2);
	await expect(unsure).toHaveAttribute('aria-pressed', 'false');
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

test('the notes in the margin can be searched alone', async ({ page }) => {
	await page.goto('/search');
	const only = page.getByRole('group', { name: 'Search only in regions of these kinds' });
	// Named before there is one, so that a person knows of it.
	const notes = only.getByRole('button', { name: /^Marginal note/ });
	await expect(notes).toBeDisabled();
	await expect(only.getByRole('button', { name: /^Table/ })).toBeDisabled();

	await openExample(page, 1);
	await page.getByRole('button', { name: 'More for 1 Text' }).click();
	await page.getByRole('menuitem', { name: 'Kind of region' }).click();
	await page.getByRole('menuitemradio', { name: 'Marginal note' }).click();
	await page.getByRole('link', { name: 'Search in all volumes' }).click();
	await notes.click();
	await expect(notes).toHaveAttribute('aria-pressed', 'true');
	await expect(found(page)).toHaveCount(1);
	await expect(found(page)).toContainText('Page 1');
});
