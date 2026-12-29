import type { Page } from '@playwright/test';
import { expect, lines, openExample, test } from './fixtures.ts';

const gallerySearch = (page: Page) => page.getByRole('searchbox', { name: 'Page number or word' });
const replaceWindow = (page: Page) => page.getByRole('dialog', { name: /^Replace “/ });
const places = (page: Page) => replaceWindow(page).locator('[data-replace-place]');
const chosen = (page: Page) => replaceWindow(page).locator('[data-replace-place="chosen"]');
const status = (page: Page) => replaceWindow(page).locator('[data-replace-status]');

/** Search in the examples' gallery, and have what was found replaced. */
async function open(page: Page, query: string): Promise<void> {
	await page.goto('/viewer?volume=examples');
	await expect(page.getByRole('article')).toHaveCount(8);
	await gallerySearch(page).fill(query);
	await page.getByRole('button', { name: 'Replace…' }).click();
	await expect(replaceWindow(page)).toBeVisible();
}

test('a word is replaced in the whole volume, and one Undo takes all of it back', async ({
	page,
}) => {
	await open(page, 'zink');
	// Whole words are chosen by themselves, and longer ones that begin so are not.
	await expect(places(page)).toHaveCount(7);
	await expect(chosen(page)).toHaveCount(3);
	await expect(status(page)).toContainText('3 of 7 places chosen');
	// Nothing can be done before it is said what is to stand there.
	await expect(replaceWindow(page).locator('[data-action=replace]')).toBeDisabled();
	await replaceWindow(page).getByRole('textbox', { name: 'Replace with' }).fill('koppar');
	await expect(chosen(page).first()).toContainText('300 ℔. zink → koppar, värdt');

	await replaceWindow(page)
		.getByRole('checkbox', { name: /^All places/ })
		.click();
	await expect(status(page)).toContainText('All 7 places chosen');
	await replaceWindow(page).getByRole('button', { name: 'Replace 7 places' }).click();
	await expect(replaceWindow(page)).toBeHidden();
	const notice = page.getByText('Replaced in 7 places on 2 pages');
	await expect(notice).toBeVisible();

	await gallerySearch(page).fill('kopparen');
	await expect(page.getByRole('article')).toHaveCount(2);
	await page.getByRole('button', { name: 'Undo' }).first().click();
	await expect(page.getByText('Taken back in 7 places on 2 pages')).toBeVisible();
	await expect(notice).toBeHidden();
	await expect(page.getByText('No page matches')).toBeVisible();
	await gallerySearch(page).fill('zink');
	await expect(page.getByRole('article')).toHaveCount(2);
});

test('only the chosen places are replaced, and none chosen is said', async ({ page }) => {
	await open(page, 'zink');
	const window = replaceWindow(page);
	await window.getByRole('textbox', { name: 'Replace with' }).fill('koppar');
	await window.getByRole('checkbox', { name: /^All places/ }).click();
	await window.getByRole('checkbox', { name: /^All places/ }).click();
	await expect(status(page)).toHaveText('No place is chosen. Tick those that are to be changed.');
	await expect(window.locator('[data-action=replace]')).toBeDisabled();
	await places(page).first().click();
	await expect(status(page)).toContainText('1 of 7 places chosen');
	await window.getByRole('button', { name: 'Replace 1 place' }).click();
	await expect(page.getByText('Replaced in 1 place on 1 page')).toBeVisible();
	await gallerySearch(page).fill('koppar');
	await expect(page.getByRole('article')).toHaveCount(1);
});

test('a word that is cut over two lines is left alone, and leads to its page', async ({ page }) => {
	await open(page, 'Carling');
	await expect(replaceWindow(page).locator('[data-replace-notes]')).toHaveText(
		/\d places? go(es)? over the end of a line/,
	);
	const cut = replaceWindow(page).locator('[data-replace-place=cut]').first();
	await expect(cut).toContainText('Gustaf Adolf Car¬');
	await expect(cut.getByRole('checkbox')).toHaveCount(0);
	await cut.getByRole('link', { name: 'Show on its page' }).click();
	await expect(replaceWindow(page)).toBeHidden();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Examples, Page 2');
	await expect(
		page.getByRole('treeitem', { selected: true }).filter({ hasText: 'Gustaf Adolf Car¬' }),
	).toBeVisible();
});

test('from an open page it goes for the volume too, and so does the Undo there', async ({
	page,
}) => {
	await openExample(page, '2-left');
	await page.getByRole('searchbox', { name: 'Search the page' }).fill('Johansson');
	await page.getByRole('button', { name: 'Replace…' }).click();
	const window = replaceWindow(page);
	await window.getByRole('textbox', { name: 'Replace with' }).fill('Jonsson');
	await window.getByRole('button', { name: /^Replace \d places$/ }).click();
	await expect(page.getByText(/^Replaced in \d places on 2 pages$/)).toBeVisible();
	await page.getByRole('searchbox', { name: 'Search the page' }).fill('');
	const first = lines(page).filter({ hasText: 'den Tobias' });
	await expect(first).toContainText('den Tobias Jonsson i huset');
	await first.click();
	await page.keyboard.press('Control+z');
	await expect(first).toContainText('den Tobias Johansson i huset');
	await expect(page.getByText(/^Taken back in \d places on 2 pages$/)).toBeVisible();
	await openExample(page, '2-right');
	await expect(lines(page).filter({ hasText: 'Jonsson' })).toHaveCount(0);
});

test('the volume is as it was left when the app is opened again', async ({ page }) => {
	await open(page, 'zink');
	await replaceWindow(page).getByRole('textbox', { name: 'Replace with' }).fill('koppar');
	await replaceWindow(page).getByRole('button', { name: 'Replace 3 places' }).click();
	await expect(page.getByText('Replaced in 3 places on 2 pages')).toBeVisible();
	await page.reload();
	await gallerySearch(page).fill('koppar');
	await expect(page.getByRole('article')).toHaveCount(2);
});

test('a page that was corrected in a second window keeps the new word there', async ({ page }) => {
	const other = await page.context().newPage();
	await openExample(other, 4);
	await open(page, 'och');
	await replaceWindow(page).getByRole('textbox', { name: 'Replace with' }).fill('samt');
	await replaceWindow(page)
		.getByRole('button', { name: /^Replace \d+ places$/ })
		.click();
	await expect(lines(other).filter({ hasText: /\bsamt\b/ })).not.toHaveCount(0);
	// What another window has changed is not taken back there.
	await expect(other.getByRole('button', { name: 'Undo' })).toHaveCount(0);
	await lines(other).first().click();
	await other.keyboard.press('e');
	await expect(other.getByRole('textbox', { name: 'Correct the line' })).toBeFocused();
	await other.keyboard.press('End');
	await other.keyboard.type(' zeppelinare');
	await other.keyboard.press('Enter');
	await gallerySearch(page).fill('zeppelinare');
	await expect(page.getByRole('article')).toHaveCount(1);
	await page.locator('[data-gallery] [data-action=undo]').click();
	await expect(page.getByText(/^Taken back in \d+ places on \d pages$/)).toBeVisible();
	await expect(page.getByText(/^On 1 page something else was changed since/)).toBeVisible();
	await expect(lines(other).filter({ hasText: /\bsamt\b/ })).not.toHaveCount(0);
	await expect(lines(other).first()).toContainText('zeppelinare');
});
