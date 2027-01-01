import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, lines, openExample, openFiles, openMany, scan, test, turn } from './fixtures.ts';

const field = (page: Page) => page.getByRole('searchbox', { name: 'Search in all volumes' });
const found = (page: Page) => page.locator('[data-found-page]');
const beside = (page: Page) => page.getByRole('region', { name: 'The page that was found' });
const amount = (page: Page) => page.locator('[data-said]');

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

	await beside(page).getByRole('link', { name: 'Open the page' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Page 2');
	await expect(lines(page).first()).toContainText('den Tobias Johansson');
	const trail = page.getByRole('navigation', { name: 'Where you are' });
	// The path says where the page belongs, and the way back stands beside it.
	await expect(trail).toContainText(/Examples.*Page 2/);
	await page.getByRole('link', { name: 'Back to results' }).click();
	await expect(field(page)).toHaveValue('Tobias Johanson');
	await expect(found(page).first()).toContainText('den Tobias Johansson');
});

test('the way back to the results goes once the person is among the volumes', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('Johansson');
	await beside(page).getByRole('link', { name: 'Open the page' }).click();
	const back = page.getByRole('link', { name: 'Back to results' });
	await expect(back).toBeVisible();
	await page.getByRole('link', { name: 'Volumes', exact: true }).click();
	await expect(back).toHaveCount(0);
	await openExample(page, 2);
	await expect(back).toHaveCount(0);
});

test('the top bar says which part of the app one is in', async ({ page }) => {
	const volumes = page.getByRole('link', { name: 'Volumes', exact: true });
	const search = page.getByRole('link', { name: 'Search', exact: true });
	await openExample(page, 2);
	await expect(volumes).toHaveAttribute('aria-current', 'true');
	await expect(search).not.toHaveAttribute('aria-current');
	await search.click();
	await expect(search).toHaveAttribute('aria-current', 'page');
	await expect(volumes).not.toHaveAttribute('aria-current');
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

test('a page that only has a similar word says so', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('Johanna');
	await expect(found(page).first()).toContainText('Johansson');
	await expect(found(page).first()).toContainText('similar word');
	await field(page).fill('Johansson');
	await expect(found(page).first().locator('mark').first()).toHaveText('Johansson');
	await expect(found(page).first()).not.toContainText('similar word');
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
	await page.locator('[data-action=tag-as]').click();
	await page.locator('[data-tag-kind=place]').click();
	await page.getByRole('link', { name: 'Search' }).click();
	const places = await openMany(page, 'tags', 'place');
	await expect(places.locator('xpath=ancestor::label')).toHaveText(/Place\s*1/);
	await places.click();
	await page.keyboard.press('Escape');
	await expect(found(page)).toHaveCount(1);
	await expect(found(page).locator('mark')).toHaveText('Mommouth');
	await expect(beside(page).getByRole('heading')).toContainText('Page 1');
	// With a word, only what is in those lines is found.
	await field(page).fill('Johansson');
	await expect(found(page)).toHaveCount(0);
	await field(page).fill('');
	await page.locator('[data-action=filter-clear]').click();
	await expect(amount(page)).toBeEmpty();
});

test('one volume alone can be searched', async ({ page }) => {
	await openFiles(page, scan('royal-letter'));
	await page.goto('/search');
	await field(page).fill('Johansson');
	await expect(found(page)).not.toHaveCount(0);
	await page.locator('[data-many=volumes]').click();
	await page.locator('[data-choices]').getByText('royal-letter.jpg').click();
	await expect(found(page)).toHaveCount(0);
});

test('a filter searches only what it asks for', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('Johansson smedja');
	await expect(found(page)).toHaveCount(2);
	// The model was sure of these lines.
	const states = page.locator('[data-many=states]');
	await expect(states).toHaveText(/Status: all/);
	await turn(page, 'states', 'unsure');
	await expect(states).toHaveText(/Status: Unsure/);
	await expect(amount(page)).toHaveText(/^Nothing/);
	await page.locator('[data-action=filter-clear]').click();
	await expect(found(page)).toHaveCount(2);
	await expect(states).toHaveText(/Status: all/);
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
	// Named before there is one, so that a person knows of it.
	await expect(await openMany(page, 'kinds', 'marginalia')).toBeDisabled();
	await expect(await openMany(page, 'kinds', 'table')).toBeDisabled();
	// Nothing is chosen, and that is all of it.
	await expect(await openMany(page, 'kinds', 'all')).toBeChecked();
	await expect(page.locator('[data-many=kinds]')).toHaveText(/Search in: all/);

	await openExample(page, 1);
	await page.getByRole('button', { name: 'More for 1 Text' }).click();
	await page.getByRole('menuitem', { name: 'Kind of region' }).click();
	await page.getByRole('menuitemradio', { name: 'Marginal note' }).click();
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	const notes = await openMany(page, 'kinds', 'marginalia');
	await notes.click();
	await expect(notes).toBeChecked();
	await expect(await openMany(page, 'kinds', 'all')).not.toBeChecked();
	await expect(found(page)).toHaveCount(1);
	await expect(found(page)).toContainText('Page 1');
});

const byWords = (page: Page) => page.getByRole('radio', { name: 'Words', exact: true });
const byMeaning = (page: Page) => page.getByRole('radio', { name: 'Meaning', exact: true });

/** In place of the model, one to which a blacksmith and a smedja are the same thing, and every other word is nothing. */
async function withSmallModel(page: Page): Promise<() => number> {
	let asked = 0;
	await page.context().route('https://huggingface.co/**/multilingual-e5-small/**', (route) => {
		asked++;
		const isModel = route.request().url().endsWith('.onnx');
		const file = isModel ? './meaning-model.bin' : './meaning-tokenizer.json';
		return route.fulfill({
			path: fileURLToPath(new URL(file, import.meta.url)),
			headers: { 'access-control-allow-origin': '*' },
		});
	});
	return () => asked;
}

test('a page is found by what it is about, once that is asked for, and also on the next visit', async ({
	page,
}) => {
	const asked = await withSmallModel(page);
	await page.goto('/search');
	await field(page).fill('blacksmith');
	await expect(amount(page)).toHaveText('Nothing in your volumes fits “blacksmith”');
	await expect(byWords(page)).toBeChecked();
	await expect(byMeaning(page)).toHaveAttribute('aria-description', /135 MB/);
	expect(asked()).toBe(0);

	// What finds nothing offers the other way, but not for a word in quotation marks: that is asked for as it is.
	const tryMeaning = page.getByRole('button', { name: 'Search by meaning' });
	await expect(tryMeaning).toBeVisible();
	await field(page).fill('"blacksmith"');
	await expect(tryMeaning).toHaveCount(0);
	await field(page).fill('blacksmith');
	await tryMeaning.click();
	await expect(field(page)).toBeFocused();
	await expect(byMeaning(page)).toBeChecked();
	await expect(byMeaning(page)).toHaveAttribute('aria-description', /\d pages are ready/);
	await expect(found(page)).toHaveCount(1);
	await expect(found(page).first()).toContainText('by meaning');
	await expect(beside(page).getByRole('heading')).toContainText('Page 2 left');

	// The switch and what was made are still there. In quotation marks it is the words that count.
	await page.reload();
	await expect(byMeaning(page)).toBeChecked();
	await expect(byMeaning(page)).toHaveAttribute('aria-description', /\d pages are ready/);
	await expect(field(page)).toHaveValue('blacksmith');
	await expect(found(page)).toHaveCount(1);
	await field(page).fill('"blacksmith"');
	await expect(amount(page)).toHaveText(/^Nothing in your volumes fits/);
	await field(page).fill('blacksmith');
	await expect(found(page)).toHaveCount(1);
	await byWords(page).click();
	await expect(amount(page)).toHaveText(/^Nothing in your volumes fits/);
});

test('the words are searched where the model cannot be had, and it can be tried again', async ({
	page,
}) => {
	await page.goto('/search');
	await byMeaning(page).click();
	const progress = page.locator('[data-meaning-progress]');
	await expect(progress).toContainText('Check that the computer is online');
	await field(page).fill('Johansson smedja');
	await expect(found(page)).toHaveCount(2);
	await withSmallModel(page);
	await progress.getByRole('button', { name: 'Try again' }).click();
	await expect(byMeaning(page)).toHaveAttribute('aria-description', /\d pages are ready/);
	await field(page).fill('blacksmith');
	await expect(found(page)).toHaveCount(1);
});

test('several volumes are searched at once, and the filter has the place that it has in the gallery', async ({
	page,
}) => {
	await openFiles(page, scan('royal-letter'));
	await page.goto('/search');
	await field(page).fill('Johansson');
	await expect(found(page)).not.toHaveCount(0);
	const many = await found(page).count();
	const volumes = page.locator('[data-many=volumes]');
	await volumes.click();
	await page.locator('[data-choices]').getByText('royal-letter.jpg').click();
	await expect(found(page)).toHaveCount(0);
	await page.locator('[data-choices]').getByText('Examples', { exact: true }).click();
	await page.keyboard.press('Escape');
	await expect(found(page)).toHaveCount(many);

	// All of it is always there, and one press takes it back; the word stays.
	const clear = page.getByRole('button', { name: 'Show all' });
	await clear.click();
	await expect(volumes).toHaveText(/Volumes: all/);
	await expect(clear).toHaveCount(0);
	await expect(field(page)).toHaveValue('Johansson');
	await expect(field(page)).toBeFocused();
});

test('only lines that the model was unsure enough of are searched', async ({ page }) => {
	await page.goto('/search');
	await page.getByRole('slider', { name: 'Confidence per line: upper limit' }).focus();
	for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
	await expect(page.getByText('under 80 %')).toBeVisible();
	await expect(found(page)).not.toHaveCount(0);
});

test('a search and its filter are there after the page is loaded again', async ({ page }) => {
	await page.goto('/search');
	await field(page).fill('zink');
	await expect(amount(page)).toHaveText(/^2 pages/);
	await page.reload();
	await expect(field(page)).toHaveValue('zink');
	await expect(amount(page)).toHaveText(/^2 pages/);
});

test('the way back to what was found stands where the search led, and not where it began', async ({
	page,
}) => {
	await openExample(page, 1);
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	// The parts of the app stand where they stood, and the page is one press away.
	await expect(page.getByRole('link', { name: 'Volumes', exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Back to page 1' }).click();
	await expect(page).toHaveURL(/page=1/);
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	await field(page).fill('zink');
	// A link, so that it can be opened in a tab of its own too.
	await beside(page).getByRole('link', { name: 'Open the page' }).click();
	const back = page.getByRole('link', { name: 'Back to results' });
	await expect(back).toBeVisible();
	await expect(page.getByRole('searchbox', { name: 'Search the page' })).toHaveValue('zink');
	await page.goBack();
	await expect(found(page)).toHaveCount(2);
	await page.goBack();
	await expect(page).toHaveURL(/page=1/);
	await expect(back).toBeHidden();
	await page.goForward();
	await expect(found(page)).toHaveCount(2);
	await page.goForward();
	await expect(back).toBeVisible();
});

test('the page beside the results has the tools of an open page above it, and all of the height', async ({
	page,
}) => {
	await page.goto('/search');
	await page.getByRole('searchbox', { name: 'Search in all volumes' }).fill('Johansson');
	const beside = page.locator('[data-found-on]');
	const stage = beside.getByTestId('image-stage');
	await expect(stage).toHaveAttribute('data-picture', /x/);

	const dock = beside.getByTestId('zoom-controls');
	await expect(beside.getByRole('button', { name: 'Magnifier' })).toBeVisible();
	await beside.getByRole('button', { name: 'Layers' }).click();
	await page.getByRole('switch', { name: 'Words' }).click();
	await expect(page.getByRole('switch', { name: 'Words' })).toBeChecked();
	await page.keyboard.press('Escape');

	const [all, tools] = [(await stage.boundingBox())!, (await dock.boundingBox())!];
	expect(tools.y + tools.height).toBeLessThan(all.y + all.height);
	await dock.getByRole('button', { name: 'Fit' }).click();
	// The page comes to rest above the dock.
	await expect
		.poll(async () => {
			const shown = Number((await stage.getAttribute('data-picture'))!.split('x')[1]);
			return all.height - shown > all.y + all.height - tools.y;
		})
		.toBe(true);
});

test('the button for replacing stays under the pointer, and another way to search ends it', async ({
	page,
}) => {
	await page.goto('/search');
	await page.getByRole('searchbox', { name: 'Search in all volumes' }).fill('zink');
	const replace = page.locator('[data-action=replace-open]');
	await expect(replace).toBeEnabled();
	const before = (await replace.boundingBox())!;
	await replace.click();
	await expect(page.getByRole('region', { name: 'Replace in Examples' })).toBeVisible();
	expect(await replace.boundingBox()).toEqual(before);
	await page.getByRole('radio', { name: 'Pictures' }).click();
	await expect(page.getByRole('region', { name: 'Replace in Examples' })).toBeHidden();
});

test('what is found has one colour, chosen once, on the page, in the lists and where it is replaced', async ({
	page,
}) => {
	await page.goto('/search');
	await page.getByRole('searchbox', { name: 'Search in all volumes' }).fill('zink');
	const mark = page.locator('[data-found-page] mark').first();
	await expect(mark).toBeVisible();
	const before = await mark.evaluate((one) => getComputedStyle(one).backgroundColor);

	await page.getByRole('button', { name: 'Found: colour' }).click();
	await page
		.locator('label')
		.filter({ has: page.getByRole('radio', { name: 'Green' }) })
		.click();
	await page.keyboard.press('Escape');
	await expect
		.poll(() => mark.evaluate((one) => getComputedStyle(one).backgroundColor))
		.not.toBe(before);
	const chosen = await page.evaluate(() =>
		document.documentElement.style.getPropertyValue('--found'),
	);

	await page.getByRole('button', { name: 'Layers' }).click();
	await expect(page.locator('[data-layer=found] [data-action=colour] > span')).toHaveAttribute(
		'style',
		/background/,
	);
	await page.keyboard.press('Escape');

	await page.locator('[data-action=replace-open]').click();
	const frame = page.locator('[data-replace-crop=here] > span').first();
	await expect(frame).toBeVisible();
	const [border, asked] = await frame.evaluate((one, colour) => {
		const other = document.createElement('i');
		other.style.color = colour;
		document.body.append(other);
		const said = [getComputedStyle(one).borderTopColor, getComputedStyle(other).color];
		other.remove();
		return said;
	}, chosen);
	expect(border).toBe(asked);

	// It is kept between visits.
	await page.reload();
	await expect
		.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--found')))
		.toBe(chosen);
});
