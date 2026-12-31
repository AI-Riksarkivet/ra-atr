import type { Page } from '@playwright/test';
import { connect, expect, lines, openExample, openFiles, scan, test, turn } from './fixtures.ts';

const searchAll = (page: Page) => page.getByRole('searchbox', { name: 'Search in all volumes' });
const gallerySearch = (page: Page) => page.getByRole('searchbox', { name: 'Page number or word' });
const replaceWindow = (page: Page) => page.getByRole('region', { name: /^Replace in / });
const back = (page: Page) => page.locator('[data-action=replace-leave]');
/** Out of replacing, and to where the person was before. */
async function leave(page: Page): Promise<void> {
	await back(page).click();
	await page.goBack();
}
const field = (page: Page) => replaceWindow(page).getByRole('textbox', { name: /^Replace in / });
const places = (page: Page) => page.locator('[data-replace-place]');
const chosen = (page: Page) => page.locator('[data-replace-place="chosen"]');
const status = (page: Page) => replaceWindow(page).locator('[data-replace-status]');

/** From the examples' gallery to the search page, and have what is found there replaced. */
async function open(page: Page, query: string): Promise<void> {
	await page.goto('/viewer?volume=examples');
	await expect(page.getByRole('article')).toHaveCount(8);
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await searchAll(page).fill(query);
	await page.locator('[data-action=replace-open]').click();
	await expect(replaceWindow(page)).toBeVisible();
}

test('a word is replaced in the whole volume, and one Undo takes all of it back', async ({
	page,
}) => {
	await open(page, 'zink');
	// Whole words are chosen by themselves, and longer ones that begin so are not.
	await expect(places(page)).toHaveCount(7);
	await expect(chosen(page)).toHaveCount(3);
	await expect(status(page)).toContainText('3 of 7 places selected');
	// Nothing can be done before it is said what is to stand there.
	await expect(replaceWindow(page).locator('[data-action=replace]')).toBeDisabled();
	await field(page).fill('koppar');
	await expect(chosen(page).first()).toContainText('300 ℔. zink → koppar, värdt');

	await replaceWindow(page)
		.getByRole('checkbox', { name: /^All places/ })
		.click();
	await expect(status(page)).toContainText('All 7 places selected');
	await replaceWindow(page).getByRole('button', { name: 'Replace 7 selected' }).click();
	const notice = page.getByText('Replaced in 7 places on 2 pages');
	await expect(notice).toBeVisible();
	// The keyboard is where the next word is typed.
	await expect(field(page)).toBeFocused();
	await leave(page);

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
	await field(page).fill('koppar');
	await window.getByRole('checkbox', { name: /^All places/ }).click();
	await window.getByRole('checkbox', { name: /^All places/ }).click();
	await expect(status(page)).toHaveText('No place is selected. Tick those that are to be changed.');
	await expect(window.locator('[data-action=replace]')).toBeDisabled();
	await places(page).first().getByRole('checkbox').click();
	await expect(status(page)).toContainText('1 of 7 places selected');
	await window.getByRole('button', { name: 'Replace 1 selected' }).click();
	await expect(page.getByText('Replaced in 1 place on 1 page')).toBeVisible();
	await leave(page);
	await gallerySearch(page).fill('koppar');
	await expect(page.getByRole('article')).toHaveCount(1);
});

test('a word that is cut over two lines is replaced in both, and its page can be opened', async ({
	page,
}) => {
	await open(page, 'Carling');
	const cut = page.locator('[data-replace-place]').filter({ hasText: 'Gustaf Adolf Car' }).first();
	// Of one letter there are no two halves.
	await field(page).fill('C');
	await expect(cut.getByRole('checkbox')).toHaveCount(0);
	await expect(replaceWindow(page).locator('[data-replace-notes]')).toHaveText(
		/\d places? go(es)? over the end of a line/,
	);
	await field(page).fill('Karlsing');
	await expect(cut.getByRole('checkbox')).toBeChecked();
	await expect(cut.locator('ins')).toHaveCount(2);
	await expect(cut.locator('ins').first()).toHaveText('Karl');
	await replaceWindow(page)
		.getByRole('button', { name: /^Replace \d selected$/ })
		.click();
	await expect(page.getByText(/^Replaced in \d places?/)).toBeVisible();
	await field(page).fill('');
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
	await cut.getByRole('button', { name: 'Show on page' }).click();
	await page.locator('[data-action=open-found]').click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Examples, Page 2');
	await expect(page.getByRole('searchbox', { name: 'Search the page' })).toHaveValue('Carling');
});

test('it goes for the whole volume, and so does the Undo on one of its pages', async ({ page }) => {
	await openExample(page, '2-left');
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await searchAll(page).fill('Johansson');
	await page.locator('[data-action=replace-open]').click();
	await field(page).fill('Jonsson');
	await replaceWindow(page)
		.getByRole('button', { name: /^Replace \d selected$/ })
		.click();
	await expect(page.getByText(/^Replaced in \d places on 2 pages$/)).toBeVisible();
	await leave(page);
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
	await field(page).fill('koppar');
	await replaceWindow(page).getByRole('button', { name: 'Replace 3 selected' }).click();
	await expect(page.getByText('Replaced in 3 places on 2 pages')).toBeVisible();
	await page.goto('/viewer?volume=examples');
	await gallerySearch(page).fill('koppar');
	await expect(page.getByRole('article')).toHaveCount(2);
});

test('a page that was corrected in a second window keeps the new word there', async ({ page }) => {
	const other = await page.context().newPage();
	await openExample(other, 4);
	await open(page, 'och');
	await field(page).fill('samt');
	await replaceWindow(page)
		.getByRole('button', { name: /^Replace \d+ selected$/ })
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
	await leave(page);
	await gallerySearch(page).fill('zeppelinare');
	await expect(page.getByRole('article')).toHaveCount(1);
	await page.locator('[data-gallery] [data-action=undo]').click();
	await expect(page.getByText(/^Taken back in \d+ places on \d pages$/)).toBeVisible();
	await expect(page.getByText(/^On 1 page something else was changed since/)).toBeVisible();
	await expect(lines(other).filter({ hasText: /\bsamt\b/ })).not.toHaveCount(0);
	await expect(lines(other).first()).toContainText('zeppelinare');
});

test('it goes by the filter that the word was searched with, which can be changed there', async ({
	page,
}) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'More for 1 Text' }).click();
	await page.getByRole('menuitem', { name: 'Kind of region' }).click();
	await page.getByRole('menuitemradio', { name: 'Marginal note' }).click();
	const kind = 'marginalia';
	await open(page, 'den');
	await expect(places(page)).not.toHaveCount(0);
	const all = await places(page).count();
	await back(page).click();

	await turn(page, 'kinds', kind);
	await page.locator('[data-action=replace-open]').click();
	await expect(page.locator('[data-find-filter] [data-many=kinds]')).toHaveText(/Marginal note/);
	await expect.poll(() => places(page).count()).toBeLessThan(all);
	await turn(page, 'kinds', kind);
	await expect(places(page)).toHaveCount(all);
});

test('Enter replaces, and Undo there takes it back', async ({ page }) => {
	await open(page, 'zink');
	await field(page).fill('koppar');
	await page.keyboard.press('Enter');
	await expect(page.getByText('Replaced in 3 places on 2 pages')).toBeVisible();
	await expect(places(page)).toHaveCount(4);
	await replaceWindow(page).getByRole('button', { name: 'Undo' }).click();
	await expect(places(page)).toHaveCount(7);
	await expect(chosen(page)).toHaveCount(3);
});

test('each place shows the word in the handwriting, and its page when that is asked for', async ({
	page,
}) => {
	await open(page, 'zink');
	const last = places(page).last();
	await expect(last).toBeInViewport();
	await expect(last.locator('[data-replace-crop=here] img')).toBeVisible();
	const beside = page.locator('[data-found-on]');
	await expect(beside).toBeHidden();

	// A press on the word picks it, and lets go of it.
	const isOn = (await last.getAttribute('data-replace-place')) === 'chosen';
	const before = await chosen(page).count();
	await last.locator('[data-replace-crop]').click();
	await expect(chosen(page)).toHaveCount(before + (isOn ? -1 : 1));

	// The page comes when it is asked for, and follows the keys.
	await last.getByRole('button', { name: 'Show on page' }).click();
	await expect(beside).toContainText('Page 2 right');
	await last.getByRole('checkbox').focus();
	for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
	await expect(places(page).first().getByRole('checkbox')).toBeFocused();
	await expect(beside).toContainText('Page 2 left');
	await page.keyboard.press('Space');
	const now = await chosen(page).count();
	expect(now).not.toBe(before + (isOn ? -1 : 1));

	// What was picked is kept while a page is looked at.
	await page.locator('[data-action=open-found]').click();
	await page.locator('[data-action=back-to-found]').click();
	await expect(chosen(page)).toHaveCount(now);
	await page.getByRole('button', { name: 'Hide the page' }).click();
	await expect(beside).toBeHidden();
});

test('on the search page a word is replaced in one volume, which clearing the filter leaves', async ({
	page,
}) => {
	await page.goto('/search');
	await page.getByRole('searchbox', { name: 'Search in all volumes' }).fill('zink');
	await page.locator('[data-action=replace-open]').click();
	await expect(places(page)).toHaveCount(7);
	await turn(page, 'states', 'unsure');
	await page.locator('[data-action=filter-clear]').click();
	await expect(places(page)).toHaveCount(7);
	await back(page).click();
	await expect(replaceWindow(page)).toBeHidden();
	await expect(page.locator('[data-found-page]')).not.toHaveCount(0);
});

test('Replace that is pressed before the volumes are there begins as soon as they are', async ({
	page,
}) => {
	let come = (): void => {};
	const wait = new Promise<void>((done) => (come = done));
	await page.route(/examples\/.*\.json/, async (route) => {
		await wait;
		await route.continue();
	});
	await page.goto('/search');
	await page.getByRole('searchbox', { name: 'Search in all volumes' }).fill('zink');
	const button = page.locator('[data-action=replace-open]');
	await button.click();
	await expect(button).toHaveAttribute('aria-expanded', 'true');
	await expect(places(page)).toHaveCount(0);
	come();
	await expect(places(page)).toHaveCount(7);
});

test('without a word that is searched for, that is asked for first', async ({ page }) => {
	await page.goto('/search');
	await page.locator('[data-action=replace-open]').click();
	const word = page.getByRole('searchbox', { name: 'Search for the word to replace' });
	await expect(word).toBeFocused();
	await expect(page.getByText('Search for a word first')).toBeVisible();
	await page.keyboard.type('zink');
	await expect(chosen(page)).toHaveCount(3);
	await expect(word).toBeFocused();
});

test('only what the filter shows is replaced, and the rest is selected again without it', async ({
	page,
}) => {
	await page.goto('/search');
	await page.getByRole('searchbox').fill('zink');
	await page.locator('[data-action=replace-open]').click();
	await page.locator('[data-replace-by]').fill('koppar');
	await expect(page.locator('[data-action=replace]')).toHaveText('Replace 3 selected');
	await turn(page, 'states', 'unsure');
	await page.locator('[data-action=replace]').filter({ hasText: 'Replace 2 selected' }).click();
	await expect(places(page)).toHaveCount(0);
	await turn(page, 'states', 'unsure');
	await expect(places(page)).toHaveCount(5);
	await expect(page.locator('[data-action=replace]')).toHaveText('Replace 1 selected');
});

test('the keys go on at the same place when its page is hidden', async ({ page }) => {
	await page.goto('/search');
	await page.getByRole('searchbox').fill('zink');
	await page.locator('[data-action=replace-open]').click();
	const show = places(page).nth(2).getByRole('button', { name: 'Show on page' });
	await show.click();
	await page.getByRole('button', { name: 'Hide the page' }).click();
	await expect(show).toBeFocused();
});

test('with "Match case" only the places with the same capitals are listed', async ({ page }) => {
	await page.goto('/search');
	await page.getByRole('searchbox').fill('Arbetskarlen');
	await page.locator('[data-action=replace-open]').click();
	await expect(places(page)).toHaveCount(2);
	const match = page.getByRole('checkbox', { name: 'Match case' });
	await match.click();
	await expect(places(page)).toHaveCount(1);
	await expect(places(page).locator('mark')).toHaveText('Arbetskarlen');
	await match.click();
	await expect(places(page)).toHaveCount(2);
});

test('a longer word that is typed gets its own piece of the handwriting', async ({ page }) => {
	await open(page, 'Tobias');
	const box = places(page).first().locator('[data-replace-crop=here] img + span');
	const wide = async (): Promise<number> => (await box.boundingBox())?.width ?? 0;
	await expect.poll(wide).toBeGreaterThan(0);
	const before = await wide();
	await page.getByRole('searchbox').first().fill('Tobias Johansson');
	await expect(places(page).first().locator('mark')).toHaveText('Tobias Johansson');
	await expect.poll(wide).toBeGreaterThan(1.5 * before);
});

test('replacing ends with its volume, and does not begin by itself in the next', async ({
	page,
}) => {
	await openFiles(page, scan('letter-1882'));
	await open(page, 'zink');
	await places(page).first().getByRole('button', { name: 'Show on page' }).click();
	await page.locator('[data-action=open-found]').click();
	await page.getByRole('button', { name: 'More for Examples' }).click();
	await page.getByRole('menuitem', { name: 'Remove from this computer' }).click();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: /^Remove/ })
		.click();
	await page.getByRole('link', { name: 'Search' }).click();
	const within = page.locator('[data-many=volumes]');
	await expect(within).toContainText('all');
	await within.click();
	await page.locator('[data-choices]').getByText('letter-1882').click();
	await expect(within).toContainText('letter-1882');
	await expect(replaceWindow(page)).toBeHidden();
});

test('what a model always gets wrong is put right in every page that is read from then on', async ({
	page,
	server,
}) => {
	await openFiles(page, scan('letter-1882'));
	await connect(page, server);
	await page.getByRole('button', { name: 'Settings' }).click();
	await page.getByRole('menuitem', { name: 'Words replaced in new texts' }).click();
	const list = page.getByRole('dialog', { name: 'Words replaced in new texts' });
	await list.getByRole('textbox', { name: 'The model writes' }).fill('Pehrsson');
	await list.getByRole('textbox', { name: 'It should be' }).fill('Persson');
	await list.getByRole('button', { name: 'Add' }).click();
	await expect(list.getByRole('listitem')).toHaveCount(1);
	await page.keyboard.press('Escape');

	const tools = page.getByRole('toolbar', { name: 'Tools' });
	await tools.getByRole('button', { name: 'Read the page' }).click();
	await expect(lines(page).last()).toContainText('Oluf Persson');
	const said = page.getByText('Words from your list were replaced in 1 line');
	await expect(said).toBeVisible();
	await page.getByRole('button', { name: 'Take back' }).click();
	await expect(lines(page).last()).toContainText('Oluf Pehrsson');
	await expect(said).toBeHidden();
	await page.getByRole('button', { name: 'Undo' }).first().click();
	await expect(lines(page).last()).toContainText('Oluf Persson');

	// To read the page again takes no work of the person's away, so nothing is asked.
	await page.getByRole('button', { name: 'Read again', exact: true }).click();
	await expect(lines(page).last()).toContainText('Oluf Persson');
	await expect(page.getByRole('alertdialog')).toHaveCount(0);
	await page.reload();
	await expect(said).toBeVisible();
});

test('a word that is replaced in a volume goes into the list where the person wants that', async ({
	page,
}) => {
	await open(page, 'zink');
	await field(page).fill('koppar');
	await replaceWindow(page)
		.getByRole('checkbox', { name: 'Also in every text read from now on' })
		.click();
	await replaceWindow(page).getByRole('button', { name: 'Replace 3 selected' }).click();
	await page.getByRole('button', { name: 'Settings' }).click();
	await page.getByRole('menuitem', { name: 'Words replaced in new texts' }).click();
	const list = page.getByRole('dialog', { name: 'Words replaced in new texts' });
	await expect(list.getByRole('listitem')).toContainText('zink');
	await list.getByRole('button', { name: 'Remove zink' }).click();
	await expect(list.getByText('No words yet')).toBeVisible();
});
