/** Ctrl+K: going to a volume or a command by typing. */
import { expect, openExample, test } from './fixtures.ts';

test('a person goes to a volume and back to the start by typing', async ({ page }) => {
	await openExample(page, 1);
	await page.goto('/volumes');
	await expect(page.locator('main a[href*="/viewer"]').first()).toBeVisible();
	await page.keyboard.press('Control+k');
	const window = page.getByRole('dialog', { name: 'Go to' });
	await expect(window.getByRole('combobox')).toBeFocused();
	await window.getByRole('option').first().waitFor();
	await page.keyboard.press('Enter');
	await expect(window).toHaveCount(0);
	await expect(page).toHaveURL(/\/viewer\?volume=/);

	await page.keyboard.press('Control+k');
	await expect(window.getByRole('combobox')).toBeFocused();
	await page.keyboard.type('start pa');
	await expect(window.getByRole('option').first()).toHaveText('Start page');
	await expect(window.getByRole('option', { selected: true })).toHaveText('Start page');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/$/);
});

test('a command opens its own window, which has the keyboard', async ({ page }) => {
	await page.goto('/volumes');
	await page.getByRole('button', { name: 'Help' }).click();
	await page.getByRole('menuitem', { name: /^Go to/ }).click();
	const window = page.getByRole('dialog', { name: 'Go to' });
	await expect(window.getByRole('combobox')).toBeFocused();
	await page.keyboard.type('shortc');
	await expect(window.getByRole('option', { selected: true })).toHaveText(/^Keyboard shortcuts/);
	await page.keyboard.press('Enter');
	await expect(window).toHaveCount(0);
	const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(keys).toBeVisible();
	await expect.poll(() => keys.evaluate((it) => it.contains(document.activeElement))).toBe(true);
	// What is open is to be left first.
	await page.keyboard.press('Control+k');
	await expect(window).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(keys).toHaveCount(0);
});

test('what nothing is called is searched for on the pages', async ({ page }) => {
	await openExample(page, 1);
	await page.keyboard.press('Control+k');
	const window = page.getByRole('dialog', { name: 'Go to' });
	await expect(window.getByRole('combobox')).toBeFocused();
	await page.keyboard.type('qwxz');
	await expect(window.getByRole('option')).toHaveText(['Search all pages for “qwxz”']);
	await expect(window.getByRole('option', { selected: true })).toHaveCount(1);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/search/);
	await expect(page.getByRole('searchbox').first()).toHaveValue('qwxz');
});
