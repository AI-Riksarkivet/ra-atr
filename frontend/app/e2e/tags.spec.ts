import type { Locator, Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, lines, openExample, saveAs, test } from './fixtures.ts';

const word = (page: Page, line: number, n: number): Locator =>
	lines(page).nth(line).locator(`[data-word="${n}"]`).first();
const tools = (page: Page): Locator => page.getByRole('group', { name: 'Tags', exact: true });
/** What is tagged in a line, piece by piece. */
const tagged = (line: Locator): Promise<string[]> =>
	line
		.locator('[data-tag]')
		.evaluateAll((parts) =>
			parts.map((part) => `${(part as HTMLElement).dataset.tag} ${part.textContent}`),
		);

/** Draws over the text from one word to the end of another, as a person does with the mouse. */
async function drawOver(page: Page, from: Locator, to: Locator): Promise<void> {
	const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
	await page.mouse.move(a.x + 1, a.y + a.height / 2);
	await page.mouse.down();
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
	await page.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 4 });
	await page.mouse.up();
}

test('words are tagged with the mouse, are listed for the volume, and stand in the files', async ({
	page,
}) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	const place = await word(page, 0, 0).boundingBox();
	await word(page, 0, 0).click();
	await expect(tools(page)).toContainText('“Mommouth”');
	// The word has taken the hint's place, and the text has not moved under the pointer for it.
	expect(await word(page, 0, 0).boundingBox()).toEqual(place);
	await tools(page).getByRole('button', { name: 'Place' }).click();
	await expect(tools(page).getByRole('button', { name: 'Place' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await drawOver(page, word(page, 0, 1), word(page, 0, 2));
	await expect(tools(page)).toContainText('“den 29/1882.”');
	await tools(page).getByRole('button', { name: 'Date' }).click();
	// The full stop is not of the date.
	await expect
		.poll(() => tagged(lines(page).first()))
		.toEqual(['place Mommouth', 'date den', 'date  ', 'date 29/1882']);

	// A kind of one's own, for words that were drawn over before it was written.
	await drawOver(page, word(page, 2, 0), word(page, 2, 1));
	await tools(page).getByRole('button', { name: 'Your own' }).click();
	await page.keyboard.type('Greeting');
	await page.keyboard.press('Enter');
	await expect(tools(page).getByRole('button', { name: 'Greeting', exact: true })).toBeVisible();
	await expect.poll(() => tagged(lines(page).nth(2))).toContain('greeting godt');

	const tei = (await saveAs(page, 'TEI')).content.toString();
	expect(tei).toContain('<placeName>Mommouth</placeName>');
	expect(tei).toContain('<date>den 29/1882</date>.');
	expect(tei).toContain('<rs type="greeting">');

	// From another page, the list leads back to the word.
	await openExample(page, 3);
	await page.getByRole('button', { name: 'All tags in the volume' }).click();
	const list = page.getByRole('dialog', { name: 'Tags in the volume' });
	await expect(list.getByRole('listitem')).toHaveCount(3);
	await list.getByRole('button', { name: /^Place/ }).click();
	await expect(list.getByRole('listitem')).toHaveCount(1);
	const download = page.waitForEvent('download');
	await list.getByRole('button', { name: 'Save as CSV' }).click();
	expect((await download).suggestedFilename()).toMatch(/tags\.csv$/);
	await list.getByRole('link', { name: 'page 1' }).click();
	await expect(list).toBeHidden();
	await expect(page).toHaveURL(/page=1$/);
	await expect(tools(page)).toContainText('“Mommouth”');
});

test('a word is tagged with the keys alone, and that is undone', async ({ page }) => {
	await openExample(page, 1);
	await page.keyboard.press('Shift+N');
	await lines(page)
		.first()
		.click({ position: { x: 5, y: 5 } });
	await page.keyboard.press('ArrowRight');
	await expect(tools(page)).toContainText('“Mommouth”');
	await page.keyboard.press('2');
	await expect.poll(() => tagged(lines(page).first())).toEqual(['place Mommouth']);
	// The same key takes it away again.
	await page.keyboard.press('2');
	await expect.poll(() => tagged(lines(page).first())).toEqual([]);
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => tagged(lines(page).first())).toEqual(['place Mommouth']);
});

test('words of running text are tagged, over the end of a line too', async ({ page }) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await page.getByText('Running text', { exact: true }).click();
	const text = page.getByRole('region', { name: 'Running text' });
	const at = (line: number, n: number) =>
		text.locator('[data-line]').nth(line).locator(`[data-word="${n}"]`).first();
	await drawOver(page, at(1, 1), at(2, 0));
	await tools(page).getByRole('button', { name: 'Person' }).click();
	await expect.poll(() => tagged(text.locator('[data-line]').nth(1))).toContain('person Svåger');
	await expect.poll(() => tagged(text.locator('[data-line]').nth(2))).toEqual(['person Må']);
});

/** What a model suggests, piece by piece. */
const suggested = (line: Locator): Promise<string[]> =>
	line
		.locator('[data-suggested]')
		.evaluateAll((parts) =>
			parts.map((part) => `${(part as HTMLElement).dataset.suggested} ${part.textContent}`),
		);

/**
 * In place of the model, one of a few kilobytes that is asked and answers in the same way: it knows the words of
 * `tagger-vocabulary.json`, and takes Mommouth for a place, and what begins with den and ends with 1882 for a date.
 */
async function withSmallTagger(page: Page): Promise<void> {
	await page.context().route('https://huggingface.co/**/*-ner-onnx/**', (route) => {
		const isModel = route.request().url().endsWith('.onnx');
		const file = isModel ? './tagger-model.bin' : './tagger-vocabulary.json';
		return route.fulfill({
			path: fileURLToPath(new URL(file, import.meta.url)),
			headers: { 'access-control-allow-origin': '*' },
		});
	});
}

test('a model suggests tags, and nothing is tagged before a person says so', async ({ page }) => {
	await withSmallTagger(page);
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await expect(tools(page)).toContainText('downloaded the first time: 126 MB');
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	const begin = tools(page).getByRole('button', { name: 'Go through them' });
	await expect(begin).toBeVisible();
	const first = lines(page).first();
	const names = ['place Mommouth', 'date den', 'date  ', 'date 29/1882'];
	expect(await suggested(first)).toEqual(names);
	expect(await tagged(first)).toEqual([]);

	// Yes, with the button; the next is in hand then, and is something else, with a key.
	await begin.click();
	await tools(page).getByRole('button', { name: 'Yes, place' }).click();
	await expect.poll(() => tagged(first)).toEqual(['place Mommouth']);
	await expect(tools(page)).toContainText('“den 29/1882.”');
	const inHand = await first.locator('[data-in-hand]').allTextContents();
	expect(inHand.join('')).toBe('den 29/1882');
	await page.keyboard.press('1');
	await expect
		.poll(() => tagged(first))
		.toEqual(names.map((name) => name.replace('date', 'person')));

	// Undone, both are suggestions again; one is refused.
	await page.keyboard.press('ControlOrMeta+z');
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => suggested(first)).toEqual(names);
	await word(page, 0, 0).click();
	await page.keyboard.press('0');
	await expect.poll(() => suggested(first)).toEqual(names.slice(1));
	expect(await tagged(first)).toEqual([]);

	// What is only suggested is in no file.
	const date = '<date>den 29/1882</date>.';
	expect((await saveAs(page, 'TEI')).content.toString()).not.toContain(date);
	await tools(page).getByRole('button', { name: 'Accept all' }).click();
	await expect(tools(page)).toContainText('no more suggestions');
	expect((await saveAs(page, 'TEI')).content.toString()).toContain(date);
});

test('the model looks for what the person has chosen', async ({ page }) => {
	await withSmallTagger(page);
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	const lookFor = tools(page).getByRole('group', { name: 'Look for' });
	await lookFor.getByRole('checkbox', { name: 'Date' }).click();
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	await expect(tools(page)).toContainText('1 suggestion');
	expect(await suggested(lines(page).first())).toEqual(['place Mommouth']);
	await tools(page).getByRole('button', { name: 'Accept all' }).click();

	// Asked again for more; with nothing chosen there is nothing to ask for.
	await lookFor.getByRole('checkbox', { name: 'Date' }).click();
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	await expect.poll(() => suggested(lines(page).first())).toContain('date den');
	await tools(page).getByRole('button', { name: 'Accept all' }).click();
	for (const name of ['Person', 'Place', 'Date'])
		await lookFor.getByRole('checkbox', { name }).click();
	await expect(tools(page).getByRole('button', { name: 'Suggest tags' })).toBeDisabled();

	// Where it finds nothing at all, it does not speak of more; and that holds for the kinds that were asked for alone.
	await lookFor.getByRole('checkbox', { name: 'Money' }).click();
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	const nothing = tools(page).getByRole('status').filter({ hasText: 'found none of these' });
	await expect(nothing).toBeVisible();
	await lookFor.getByRole('checkbox', { name: 'Organisation' }).click();
	await expect(nothing).toHaveCount(0);
});

test('says so when the model cannot be had, and can be asked again', async ({ page }) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	const ask = tools(page).getByRole('button', { name: 'Suggest tags' });
	await ask.click();
	await expect(tools(page)).toContainText('Check that the computer is online');
	await withSmallTagger(page);
	await ask.click();
	await expect(tools(page).getByRole('button', { name: 'Go through them' })).toBeVisible();
});

test('the text does not move when it is known that the model is still to be fetched', async ({
	page,
}) => {
	// The browser takes its time to say what it keeps.
	await page.addInitScript(() => {
		const { match } = CacheStorage.prototype;
		CacheStorage.prototype.match = async function (...asked) {
			await new Promise((done) => addEventListener('says-what-it-keeps', done, { once: true }));
			return match.apply(this, asked);
		};
	});
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	const size = tools(page).getByText('126 MB');
	await expect(tools(page).getByRole('button', { name: 'Suggest tags' })).toBeVisible();
	await expect(size).not.toBeVisible();
	const before = (await lines(page).first().boundingBox())!.y;
	await expect(async () => {
		await page.evaluate(() => dispatchEvent(new Event('says-what-it-keeps')));
		await expect(size).toBeVisible({ timeout: 100 });
	}).toPass();
	expect((await lines(page).first().boundingBox())!.y).toBe(before);
});

test('the suggestions are gone through with the keys alone', async ({ page }) => {
	await openExample(page, 1);
	await withSmallTagger(page);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await tools(page).getByRole('button', { name: 'Suggest tags' }).focus();
	const before = (await lines(page).first().boundingBox())!.y;
	await page.keyboard.press('Enter');
	const begin = tools(page).getByRole('button', { name: 'Go through them' });
	await expect(begin).toBeFocused();
	// The text has not moved.
	expect((await lines(page).first().boundingBox())!.y).toBe(before);
	await page.keyboard.press('Enter');
	await expect(tools(page).locator('[data-action="suggestion-yes"]')).toBeFocused();
	await expect(tools(page)).toContainText(/\d+ suggestions? left/);
	await tools(page).getByRole('button', { name: 'Accept all' }).focus();
	await page.keyboard.press('Enter');
	await expect(tools(page).getByRole('button', { name: 'Suggest tags' })).toBeFocused();
});

async function openGallery(page: Page): Promise<void> {
	await page.goto('/viewer?volume=examples');
	await expect(page.locator('[data-gallery] [data-tile]').first()).toBeVisible();
}

test('tags are suggested for a whole volume, gone through page by page, and accepted at once', async ({
	page,
}) => {
	await withSmallTagger(page);
	await openGallery(page);
	const gallery = page.locator('[data-gallery]');
	await gallery.getByRole('button', { name: 'Tags', exact: true }).click();
	const row = tools(page);
	await row.getByRole('button', { name: /^Suggest tags on \d+ pages$/ }).click();
	const found = row.locator('[data-suggested]');
	await expect(row).toContainText('have been looked for on every page');
	await expect(found).toContainText(/\d+ suggestions? on \d+ pages?/);

	// Into the first page with any, where the first is in hand; when nothing is left there, on to the next.
	await found.getByRole('button', { name: 'Go through them' }).click();
	await expect(page).toHaveURL(/page=1$/);
	await expect(tools(page)).toContainText('“Mommouth”');
	await tools(page).getByRole('button', { name: 'Accept all' }).click();
	await expect.poll(() => tagged(lines(page).first())).toContain('place Mommouth');
	const next = tools(page).getByRole('button', { name: /^Go on to page/ });
	if (await next.isVisible()) {
		await next.click();
		await expect(page).not.toHaveURL(/page=1$/);
		await expect(tools(page).locator('[data-action="suggestion-yes"]')).toBeVisible();
		await tools(page).getByRole('button', { name: 'Accept all' }).click();
	}
});

test('all suggestions of a volume are accepted in one step, and taken back in one', async ({
	page,
}) => {
	await withSmallTagger(page);
	await openGallery(page);
	const gallery = page.locator('[data-gallery]');
	await gallery.getByRole('button', { name: 'Tags', exact: true }).click();
	const row = tools(page);
	await row.getByRole('button', { name: /^Suggest tags on/ }).click();
	await expect(row).toContainText('have been looked for on every page');
	const found = row.locator('[data-suggested]');
	const said = await found.getByRole('status').textContent();
	await found.getByRole('button', { name: 'Accept all' }).click();
	await expect(page.getByText(/^Tagged in \d+ places? on \d+ pages?$/)).toBeVisible();
	await expect(found).toHaveCount(0);
	await gallery.getByRole('button', { name: 'Undo' }).click();
	await expect(found.getByRole('status')).toHaveText(said!);
});

test('tags are suggested on the picked pages alone, and what fails is told', async ({ page }) => {
	await openGallery(page);
	const gallery = page.locator('[data-gallery]');
	await gallery.getByRole('button', { name: 'Tags', exact: true }).click();
	await gallery.locator('[data-tile] > a').first().focus();
	await page.keyboard.press('Space');
	const ask = tools(page).getByRole('button', { name: 'Suggest tags on 1 page', exact: true });
	await ask.click();
	await expect(tools(page).getByRole('alert')).toContainText('Check that the computer is online');
	await withSmallTagger(page);
	await ask.click();
	await expect(tools(page).locator('[data-suggested]')).toContainText('on 1 page');
});

test('several words are chosen for one tag with the keys alone', async ({ page }) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await word(page, 0, 1).click();
	await expect(tools(page)).toContainText('“den”');
	await page.keyboard.press('Shift+ArrowRight');
	await expect(tools(page)).toContainText('“den 29/1882.”');
	await page.keyboard.press('Shift+ArrowLeft');
	await expect(tools(page)).toContainText('“den”');
	await page.keyboard.press('Shift+ArrowRight');
	await tools(page).getByRole('button', { name: 'Date' }).click();
	await expect
		.poll(() => tagged(lines(page).first()))
		.toEqual(['date den', 'date  ', 'date 29/1882']);
});
