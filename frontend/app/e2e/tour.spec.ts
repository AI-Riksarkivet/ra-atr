import { expect, lines, test } from './fixtures.ts';

test('the tour goes from pointing at a word to a page of one’s own, and waits at each step for what it asks', async ({
	page,
}) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Show me how it works' }).click();
	const tour = page.getByRole('region', { name: 'Tour' });
	// It is called "Skip" until the step is done.
	const next = tour.getByRole('button', { name: 'Next' });

	await expect(tour).toContainText('Point at a word in the text');
	await lines(page).nth(4).getByText('sända').hover();
	await next.click();

	await expect(tour).toContainText('Double-click that word');
	await lines(page).nth(1).getByText('Ålstrade', { exact: true }).dblclick();
	await page.keyboard.type('Älskade');
	await page.keyboard.press('Enter');
	await next.click();

	await expect(tour).toContainText('Press K');
	await page.keyboard.press('k');
	await next.click();

	await expect(tour).toContainText('Type “eder” here');
	await expect(page.getByRole('searchbox', { name: 'Search the page' })).toBeFocused();
	await page.keyboard.type('eder');
	await next.click();

	await expect(tour).toContainText('Press Layers');
	await page.getByRole('button', { name: 'Layers' }).click();
	await page.getByRole('switch', { name: 'Words' }).click();
	await page.keyboard.press('Escape');
	await next.click();

	await expect(tour).toContainText('Press Export');
	await page.getByRole('button', { name: 'Export' }).click();
	await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible();
	await page.keyboard.press('Escape');

	await expect(tour).toContainText('That was the page');
	await next.click();

	await expect(tour).toContainText('searches all your volumes');
	await page.getByRole('searchbox', { name: 'Search in all volumes' }).fill('eder');
	await next.click();

	await expect(tour).toContainText('Words finds what is written');
	await next.click();

	await expect(tour).toContainText('Press Replace');
	await page.getByRole('button', { name: 'Replace', exact: true }).first().click();
	await expect(tour).toContainText('9 of 10');
	await next.click();

	await expect(tour).toContainText('choose what reads your pages');
	await page.locator('header button[data-engine]').click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.keyboard.press('Escape');
	await next.click();

	await expect(tour).toContainText('That was the tour');
	await tour.getByRole('link', { name: 'To the start page' }).click();
	await expect(page.getByRole('heading', { name: 'What do you want to read?' })).toBeVisible();
	await expect(tour).toBeHidden();
});
