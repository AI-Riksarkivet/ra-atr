import type { Locator, Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { connect, expect, openExample, openFiles, scan, test, theLetter } from './fixtures.ts';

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

test('what there is to know of the volume is scrolled by itself, and not the app with it', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto('/viewer?volume=examples');
	await page.locator('button[data-about]').click();
	const about = page.locator('[data-details]');
	await about.getByText('Letter in Danish').scrollIntoViewIfNeeded();
	await expect(about.getByText('Letter in Danish')).toBeInViewport();
	// Beside it, where nothing else takes the wheel.
	await page.mouse.move(200, 500);
	await page.mouse.wheel(0, 600);
	await expect(page.getByRole('banner')).toBeInViewport({ ratio: 1 });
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

test('the pages are sorted by what is left to check, and are filtered by their regions', async ({
	page,
}) => {
	await page.goto('/viewer?volume=examples');
	const first = page.getByRole('article').first();
	await expect(first).toHaveAccessibleName('Page 1');
	await page.getByRole('button', { name: 'Sort', exact: true }).click();
	await page.getByRole('menuitemradio', { name: 'Unsure lines' }).click();
	await expect(first).toHaveAccessibleName('Page 5 left');
	await expect(first).toContainText('11 unsure lines');
	await page.getByRole('menuitemradio', { name: 'Lowest first' }).click();
	await expect(first).toHaveAccessibleName('Page 1');
	await page.keyboard.press('Escape');
	// The arrow keys go by what is seen, and the order is there still for who comes back.
	await tile(page, '1').focus();
	await page.keyboard.press('ArrowRight');
	await expect(tile(page, '3')).toBeFocused();
	await page.keyboard.press('Enter');
	const heading = page.getByRole('heading', { level: 1 });
	await expect(heading).toHaveText('Examples, Page 3');
	// The arrows go on in that order and say where they lead, until the person picks a page by its number.
	const next = page.getByRole('link', { name: 'The next page' });
	await expect(next).toHaveAccessibleDescription('Page 2 left, in the order of the gallery');
	await page.keyboard.press('ArrowRight');
	await expect(heading).toHaveText('Examples, Page 2 left');
	await page.getByRole('link', { name: 'The page before' }).click();
	await expect(heading).toHaveText('Examples, Page 3');
	await page
		.getByRole('navigation', { name: 'The volume’s pages' })
		.getByRole('link', { name: /^Page 4/ })
		.click();
	await expect(heading).toHaveText('Examples, Page 4');
	await expect(next).toHaveAccessibleDescription('');
	await next.click();
	await expect(heading).toHaveText('Examples, Page 5 left');
	await page.goBack();
	await expect(page.getByRole('button', { name: 'Sort Unsure lines' })).toBeVisible();
	await expect(first).toHaveAccessibleName('Page 1');
	await page.getByRole('button', { name: 'Filter' }).click();
	await expect(page.getByText('Regions per page')).toBeVisible();
	// Only those with ten unsure lines or more.
	const least = page.getByRole('slider', { name: 'Unsure lines: lower limit' });
	await least.focus();
	for (let n = 0; n < 10; n += 1) await page.keyboard.press('ArrowRight');
	await expect(page.getByText('from 10 lines')).toBeVisible();
	await expect(tile(page, '1')).toHaveCount(0);
	await expect(tile(page, '4')).toBeVisible();
	// The search goes with the filter into its column, and back into the bar.
	const filter = page.getByRole('complementary', { name: 'Filter' });
	const field = page.getByRole('searchbox', { name: 'Page number or word' });
	await expect(filter.getByRole('searchbox')).toBeVisible();
	await field.fill('4');
	await page.getByRole('button', { name: /^Filter/ }).click();
	await expect(filter).toHaveCount(0);
	await expect(field).toHaveValue('4');
	await page.keyboard.press('/');
	await expect(field).toBeFocused();
	// It is as it was left on the next visit too.
	await page.getByRole('button', { name: /^Filter/ }).click();
	await page.reload();
	await expect(filter).toBeVisible();
});

test('a page whose picture cannot be shown is marked so, and is not offered for reading', async ({
	page,
}, testInfo) => {
	const damaged = testInfo.outputPath('m-damaged.jpg');
	await writeFile(damaged, 'no picture');
	await openFiles(page, scan('letter-1882'), damaged, scan('royal-letter'));
	const second = page.getByRole('article', { name: 'Page 2' });
	await expect(second).toContainText('Cannot be shown');
	await expect(second).toContainText('It is not a picture that can be shown here.');
	await expect(page.getByRole('button', { name: 'Read 2 pages' })).toBeVisible();
	await page.getByRole('button', { name: /^Cannot be shown/ }).click();
	await expect(page.getByRole('article')).toHaveCount(1);
	await expect(second).toBeVisible();
	// It is found out anew at the next visit.
	await page.reload();
	await expect(second).toContainText('Cannot be shown');
});

test('a page with a table that went wrong is marked, and the filter shows only such pages', async ({
	page,
}) => {
	const letter = await theLetter();
	const rows = ['Utdrag\t182\tjanuari', 'Utdelning\t379', 'Underhåll\t506\tmars'];
	const lines = rows.map((text, i) => ({ ...letter.lines[i]!, text, words: undefined }));
	const groups = [{ ...letter.groups[0]!, lineIds: lines.map(({ id }) => id) }];
	await page.route('**/examples/letter-1882.json', (route) =>
		route.fulfill({ json: { ...letter, lines, groups } }),
	);
	await page.goto('/viewer?volume=examples');
	const mark = page.locator('[data-table-doubt]');
	await expect(mark).toHaveCount(1);
	await expect(mark).toHaveAttribute('aria-description', /between 2 and 3 cells/);
	await page.locator('[data-gallery] [data-action=filter]').click();
	const only = page.getByRole('checkbox', { name: 'Tables to check' });
	await only.check();
	await expect(page.getByRole('article')).toHaveCount(1);
	// It is asked for still after the page is loaded again.
	await page.reload();
	await expect(only).toBeChecked();
	await expect(page.getByRole('article')).toHaveCount(1);
	// The page says the same of it, in the same words.
	await expect(mark).toHaveText('Check the table');
	await tile(page, '1').click();
	await expect(page.locator('[data-action=enlarge-table]')).toHaveText('Check the table');
});

test('what can be done with the selected pages stands under them, and moves none', async ({
	page,
}) => {
	await page.goto('/viewer?volume=examples');
	const where = () => tile(page, '1').boundingBox();
	await expect(tile(page, '1')).toBeVisible();
	const before = await where();
	await tile(page, '1').focus();
	await page.keyboard.press('Space');
	const tools = page.getByRole('toolbar', { name: '1 selected' });
	await expect(tools).toBeVisible();
	expect(await where()).toEqual(before);
	// It hides nothing of the pages either: they end where it begins.
	const view = page.locator('main ul').first().locator('..');
	const [pages, bar] = [(await view.boundingBox())!, (await tools.boundingBox())!];
	expect(pages.y + pages.height).toBeLessThanOrEqual(bar.y);
	await tools.getByRole('button', { name: 'Export 1' }).click();
	await expect(page.getByRole('radio', { name: /The selected page/ })).toBeChecked();
	await page.keyboard.press('Escape');
	await tools.getByRole('button', { name: 'Clear' }).click();
	await expect(tools).toHaveCount(0);
});

test('several scans are cropped in the same way, and are as before with one press', async ({
	page,
}) => {
	await page.goto('/viewer?volume=examples');
	for (const name of ['1', '3']) {
		await tile(page, name).focus();
		await page.keyboard.press('Space');
	}
	const button = page.locator('[data-action=arrange-picked]');
	await expect(button).toHaveText('Cut or crop 2');
	await button.click();
	const work = page.getByRole('region', { name: 'Cut, crop and turn 2 scans' });
	await work.getByRole('radio', { name: 'Crop' }).check({ force: true });
	// Each of them can be looked at before it is done.
	const third = work.getByRole('button', { name: 'Page 3', exact: true });
	await third.click();
	await expect(third).toHaveAttribute('aria-pressed', 'true');
	await work.getByRole('button', { name: 'Done' }).click();
	await expect(work).toHaveCount(0);
	await expect(button).toBeFocused();
	const notice = page.getByText('2 scans are changed');
	// It stays for as long as the pointer is on it. The toolbar has an Undo of its own, which says nothing.
	await notice.hover();
	await page.getByRole('button', { name: 'Undo' }).last().click();
	await expect(page.getByText('2 scans are as they were')).toBeVisible();
});

test('a cut leans with the book, and a loose leaf is kept by its own corners', async ({ page }) => {
	const saved = () => expect(page.getByText('Saving', { exact: true })).toHaveCount(0);
	const pull = async (what: Locator, x: number, y: number) => {
		await what.hover();
		const box = (await what.boundingBox())!;
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2 + x, box.y + box.height / 2 + y, { steps: 4 });
		await page.mouse.up();
	};
	const done = () => page.getByRole('button', { name: 'Done', exact: true }).click();

	await openExample(page, '2-left');
	await page.keyboard.press('c');
	const [head, foot] = ['Upper', 'Lower'].map((end) =>
		page.getByRole('slider', { name: `${end} end of the cut` }),
	) as [Locator, Locator];
	await expect(head).toBeVisible();
	const upright = await head.getAttribute('aria-valuenow');
	await pull(foot, -30, 0);
	await expect(head).toHaveAttribute('aria-valuenow', upright!);
	await expect(foot).not.toHaveAttribute('aria-valuenow', upright!);
	const leans = await foot.getAttribute('aria-valuenow');
	await done();
	await expect(page.getByText('The cut of page 2 is moved.')).toBeVisible();
	await saved();

	await openExample(page, 3);
	await page.keyboard.press('c');
	await page.getByRole('radio', { name: 'Crop' }).check({ force: true });
	await page.getByRole('radio', { name: 'Free corners' }).click();
	const corners = page.getByRole('button', { name: /^Corner \d, at/ });
	await expect(corners).toHaveCount(4);
	await pull(page.locator('[data-between="2"]'), 0, -40);
	await expect(corners).toHaveCount(5);
	await done();
	await expect(page.getByText('Page 3 is cropped.')).toBeVisible();
	await saved();

	// Both are as they were left.
	await openExample(page, 3);
	await page.keyboard.press('c');
	await expect(corners).toHaveCount(5);
	await corners.nth(3).press('Delete');
	await expect(corners).toHaveCount(4);
	await openExample(page, '2-left');
	await page.keyboard.press('c');
	await expect(foot).toHaveAttribute('aria-valuenow', leans!);
});

test('the order and the search of a gallery are there after the page is loaded again', async ({
	page,
}) => {
	await page.goto('/viewer?volume=examples');
	await page.getByRole('button', { name: 'Sort', exact: true }).click();
	await page.getByRole('menuitemradio', { name: 'Unsure lines' }).click();
	await page.keyboard.press('Escape');
	await page.getByRole('searchbox', { name: 'Page number or word' }).fill('zink');
	await expect(page.getByRole('article')).toHaveCount(2);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Sort Unsure lines' })).toBeVisible();
	await expect(page.getByRole('searchbox', { name: 'Page number or word' })).toHaveValue('zink');
	await expect(page.getByRole('article')).toHaveCount(2);
});

test('the pages of a volume are counted as in the pager where one is asked for that is not there', async ({
	page,
}) => {
	await page.goto('/viewer?volume=examples&page=99');
	await expect(page.getByText('There is no page 99')).toBeVisible();
	await expect(page.getByText('The volume has 6 pages.')).toBeVisible();
});
