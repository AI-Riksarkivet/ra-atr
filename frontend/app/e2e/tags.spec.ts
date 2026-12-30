import type { Locator, Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, lines, openExample, openFiles, openMany, saveAs, test, turn } from './fixtures.ts';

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

/** These words are seen to be chosen: lit in their line, or drawn over. */
const expectChosen = (page: Page, words: string): Promise<void> =>
	expect
		.poll(() =>
			page.evaluate(
				() =>
					getSelection()?.toString() ||
					[...document.querySelectorAll('[data-in-hand], [data-word][data-chosen]')]
						.map((part) => part.textContent)
						.join(''),
			),
		)
		.toBe(words);

/** Draws over the text from one word to the end of another, as a person does with the mouse. */
async function drawOver(page: Page, from: Locator, to: Locator): Promise<void> {
	const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
	await page.mouse.move(a.x + 1, a.y + a.height / 2);
	await page.mouse.down();
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
	await page.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 4 });
	await page.mouse.up();
}

/** The row for tags is open, and has pushed the text down as far as it does. */
async function openTags(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	// Svelte begins the one that moves it when an empty one has ended, which a frame tells of.
	await tools(page).evaluate(async (row) => {
		const isMoving = () => row.getAnimations().some(({ playState }) => playState !== 'finished');
		do {
			await Promise.all(row.getAnimations().map((one) => one.finished));
			await new Promise(requestAnimationFrame);
		} while (isMoving());
	});
}

/** Say what the chosen words name, in the list for it. */
async function tagAs(page: Page, kind: string): Promise<void> {
	await tools(page).locator('[data-action=tag-as]').click();
	const list = page.locator('[data-tag-as]');
	await list.getByRole('button', { name: kind, exact: true }).click();
	await expect(list).toHaveCount(0);
}

test('words are tagged with the mouse, are listed for the volume, and stand in the files', async ({
	page,
}) => {
	await openExample(page, 1);
	await openTags(page);
	const place = await word(page, 0, 0).boundingBox();
	await word(page, 0, 0).click();
	await expectChosen(page, 'Mommouth');
	// The word has taken the hint's place, and the text has not moved under the pointer for it.
	expect(await word(page, 0, 0).boundingBox()).toEqual(place);
	await tagAs(page, 'Place');
	await expect(tools(page).locator('[data-action=tag-as]')).toHaveText(/Tag as:\s*Place/);
	await drawOver(page, word(page, 0, 1), word(page, 0, 2));
	await expectChosen(page, 'den 29/1882.');
	await tagAs(page, 'Date');
	// The full stop is not of the date.
	await expect
		.poll(() => tagged(lines(page).first()))
		.toEqual(['place Mommouth', 'date den', 'date  ', 'date 29/1882']);

	// A kind of one's own, for words that were drawn over before it was written.
	await drawOver(page, word(page, 2, 0), word(page, 2, 1));
	await tools(page).locator('[data-action=tag-as]').click();
	await page.getByRole('textbox', { name: 'What your own tag is called' }).click();
	await page.keyboard.type('Greeting');
	await page.keyboard.press('Enter');
	await expect(tools(page).locator('[data-action=tag-as]')).toHaveText(/Tag as:\s*Greeting/);
	await expect.poll(() => tagged(lines(page).nth(2))).toContain('greeting godt');
	// The kinds are there for words; without any, the row is for what a model is to look for.
	await expect(page.locator('[data-many=look-for]')).toBeHidden();
	const below = (await lines(page).first().boundingBox())!.y;
	await tools(page).getByRole('button', { name: 'Choose no words' }).click();
	await expect(page.locator('[data-many=look-for]')).toBeVisible();
	await expect(tools(page).locator('[data-action=tag-as]')).toBeHidden();
	expect((await lines(page).first().boundingBox())!.y).toBe(below);

	const tei = (await saveAs(page, 'TEI')).content.toString();
	expect(tei).toContain('<placeName>Mommouth</placeName>');
	expect(tei).toContain('<date>den 29/1882</date>.');
	expect(tei).toContain('<rs type="greeting">');

	// From another page, the list leads back to the word.
	await openExample(page, 3);
	await page.locator('[data-volume-menu]').click();
	await page.getByRole('menuitem', { name: 'List of tags in the volume' }).click();
	const list = page.getByRole('dialog', { name: 'List of tags in the volume' });
	await expect(list.getByRole('listitem')).toHaveCount(3);
	await list.getByRole('button', { name: /^Place/ }).click();
	await expect(list.getByRole('listitem')).toHaveCount(1);
	const download = page.waitForEvent('download');
	await list.getByRole('button', { name: 'Save as CSV' }).click();
	expect((await download).suggestedFilename()).toMatch(/tags\.csv$/);
	await list.getByRole('link', { name: 'page 1' }).click();
	await expect(list).toBeHidden();
	await expect(page).toHaveURL(/page=1$/);
	await expectChosen(page, 'Mommouth');
});

test('a double press on a kind tags once: the list that closes takes no more', async ({ page }) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await word(page, 0, 0).click();
	await tools(page).locator('[data-action=tag-as]').click();
	const list = page.locator('[data-tag-as]');
	await list.getByRole('button', { name: 'Place', exact: true }).dblclick();
	await expect(list).toHaveCount(0);
	expect(await tagged(lines(page).first())).toEqual(['place Mommouth']);
});

test('all that a model can look for is chosen at once, and none of it', async ({ page }) => {
	await openExample(page, 1);
	await page.keyboard.press('Shift+N');
	const all = await openMany(page, 'look-for', 'all');
	await expect(all).not.toBeChecked();
	await all.click();
	await expect(page.locator('[data-choices] [role=checkbox][aria-checked=false]')).toHaveCount(0);
	await all.click();
	await expect(page.locator('[data-choices] [role=checkbox][aria-checked=true]')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(page.locator('[data-action=suggest-tags]')).toBeDisabled();
});

test('a word is tagged with the keys alone, and that is undone', async ({ page }) => {
	await openExample(page, 1);
	await page.keyboard.press('Shift+N');
	await lines(page)
		.first()
		.click({ position: { x: 5, y: 5 } });
	await page.keyboard.press('ArrowRight');
	await expectChosen(page, 'Mommouth');
	await page.keyboard.press('2');
	await expect.poll(() => tagged(lines(page).first())).toEqual(['place Mommouth']);
	// The same key takes it away again.
	await page.keyboard.press('2');
	await expect.poll(() => tagged(lines(page).first())).toEqual([]);
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(() => tagged(lines(page).first())).toEqual(['place Mommouth']);
});

test('words of the formatted text are tagged, over the end of a line too', async ({ page }) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await page.getByText('Formatted', { exact: true }).click();
	const text = page.getByRole('region', { name: 'Formatted' });
	const at = (line: number, n: number) =>
		text.locator('[data-line]').nth(line).locator(`[data-word="${n}"]`).first();
	await drawOver(page, at(1, 1), at(2, 0));
	await tagAs(page, 'Person');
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
	const ask = tools(page).getByRole('button', { name: 'Suggest tags' });
	await expect(ask).toHaveAttribute('aria-description', /126 MB/);
	await ask.click();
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
	await expectChosen(page, 'den 29/1882');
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

test('suggestions wait on this computer until they are answered, and are not saved with the volume', async ({
	page,
	browser,
}, testInfo) => {
	await withSmallTagger(page);
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	await expect(tools(page)).toContainText('2 suggestions');
	await word(page, 0, 0).click();
	await tools(page).getByRole('button', { name: 'No tag' }).click();
	await expect(tools(page)).toContainText('1 left');

	await page.reload();
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await expect(tools(page)).toContainText('1 suggestion');
	expect(await suggested(lines(page).first())).toEqual(['date den', 'date  ', 'date 29/1882']);

	await page.getByRole('button', { name: 'Export' }).click();
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Save the whole volume' }).click();
	const file = testInfo.outputPath('volume.ra-atr');
	await (await download).saveAs(file);
	const elsewhere = await browser.newContext();
	const there = await elsewhere.newPage();
	await openFiles(there, file);
	await there.getByRole('link', { name: /^Page 1 / }).click();
	await expect(lines(there).first()).toContainText('Mommouth');
	await there.getByRole('button', { name: 'Tags', exact: true }).click();
	await expect(tools(there)).toBeVisible();
	expect(await suggested(lines(there).first())).toEqual([]);
	await elsewhere.close();
});

test('the model looks for what the person has chosen', async ({ page }) => {
	await withSmallTagger(page);
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await turn(page, 'look-for', 'date');
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	await expect(tools(page)).toContainText('1 suggestion');
	expect(await suggested(lines(page).first())).toEqual(['place Mommouth']);
	await tools(page).getByRole('button', { name: 'Accept all' }).click();

	// Asked again for more; with nothing chosen there is nothing to ask for.
	await turn(page, 'look-for', 'date');
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	await expect.poll(() => suggested(lines(page).first())).toContain('date den');
	await tools(page).getByRole('button', { name: 'Accept all' }).click();
	for (const kind of ['person', 'place', 'date']) await turn(page, 'look-for', kind);
	await expect(tools(page).getByRole('button', { name: 'Suggest tags' })).toBeDisabled();

	// Where it finds nothing at all, it does not speak of more; and that holds for the kinds that were asked for alone.
	await turn(page, 'look-for', 'money');
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	const nothing = tools(page).getByText('found none of these');
	await expect(nothing).toBeVisible();
	await turn(page, 'look-for', 'organisation');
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
	await openTags(page);
	const ask = tools(page).getByRole('button', { name: 'Suggest tags' });
	await expect(ask).toBeVisible();
	await expect(ask).not.toHaveAttribute('aria-description', /126 MB/);
	const before = (await lines(page).first().boundingBox())!.y;
	// It is asked for one file after the other.
	await page.evaluate(() => {
		setInterval(() => dispatchEvent(new Event('says-what-it-keeps')), 20);
	});
	await expect(ask).toHaveAttribute('aria-description', /126 MB/);
	expect((await lines(page).first().boundingBox())!.y).toBe(before);
});

test('a page that was opened from the gallery has its suggestions too', async ({ page }) => {
	await withSmallTagger(page);
	await page.goto('/viewer?volume=examples');
	// The filter counts what is suggested on every page, and is gone once a page is open.
	await page.locator('[data-action=filter]').click();
	await expect(page.locator('[data-many=tags]')).toBeVisible();
	await page.locator('[data-tile] a').first().click();
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await tools(page).getByRole('button', { name: 'Suggest tags' }).click();
	await expect(tools(page)).toContainText('2 suggestions');
});

test('the suggestions are gone through with the keys alone', async ({ page }) => {
	await openExample(page, 1);
	await withSmallTagger(page);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await tools(page).getByRole('button', { name: 'Suggest tags' }).focus();
	await page.keyboard.press('Enter');
	const begin = tools(page).getByRole('button', { name: 'Go through them' });
	await expect(begin).toBeFocused();
	// From here on the text stays where it is.
	const top = async () => (await lines(page).first().boundingBox())!.y;
	const before = await top();
	await page.keyboard.press('Enter');
	await expect(tools(page).locator('[data-action="suggestion-yes"]')).toBeFocused();
	expect(await top()).toBe(before);
	await expect(tools(page)).toContainText(/\d+ left/);
	await tools(page).getByRole('button', { name: 'Accept all' }).focus();
	await page.keyboard.press('Enter');
	await expect(tools(page).getByRole('button', { name: 'Suggest tags' })).toBeFocused();
	expect(await top()).toBe(before);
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
	await expect(row).toContainText('Every page is looked through');
	await expect(found).toContainText(/\d+ suggestions? on \d+ pages?/);

	// Into the first page with any, where the first is in hand; when nothing is left there, on to the next.
	await found.getByRole('button', { name: 'Go through them' }).click();
	await expect(page).toHaveURL(/page=1$/);
	await expectChosen(page, 'Mommouth');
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
	await expect(row).toContainText('Every page is looked through');
	const found = row.locator('[data-suggested]');
	const said = await found.getByRole('status').textContent();
	// Each card says what is named on its page, with a broken line while nobody has said yes.
	const places = gallery.locator('[data-tile]').first().locator('[data-card-tag=place]');
	await expect(places).toHaveAttribute('aria-description', /^Place: Mommouth.*only suggested$/);
	await found.getByRole('button', { name: 'Accept all' }).click();
	await expect(places).toHaveAttribute('aria-description', /^Place: Mommouth[^.]*$/);
	await expect(page.getByText(/^Tagged in \d+ places? on \d+ pages?$/)).toBeVisible();
	await expect(found).toHaveCount(0);
	await gallery.getByRole('button', { name: 'Undo' }).click();
	await expect(found.getByRole('status')).toHaveText(said!);
});

test('tags are suggested on the selected pages alone, and what fails is told', async ({ page }) => {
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

test('a tag of one’s own is made where the kinds are chosen, and is looked for at once', async ({
	page,
}) => {
	await openGallery(page);
	const gallery = page.locator('[data-gallery]');
	await gallery.getByRole('button', { name: 'Tags', exact: true }).click();
	await openMany(page, 'look-for', 'person');
	await page.getByRole('textbox', { name: 'What your own tag is called' }).fill('Ship');
	await page.keyboard.press('Enter');
	await expect(await openMany(page, 'look-for', 'ship')).toBeChecked();
	await expect(page.locator('[data-many=look-for]')).toHaveText(/Person, Place \+2/);
	await page.getByRole('button', { name: 'Do not offer Ship any more' }).click();
	await expect(page.locator('[data-choice=ship]')).toHaveCount(0);
	await expect(page.locator('[data-many=look-for]')).toHaveText(/Person, Place, Date/);
});

test('the gallery shows only the pages with a tag of the kinds that are asked for', async ({
	page,
}) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await word(page, 0, 0).click();
	await tagAs(page, 'Place');
	await openGallery(page);
	await page.locator('[data-gallery] [data-action=filter]').click();
	await turn(page, 'tags', 'place');
	await expect(page.locator('[data-gallery] [data-tile]')).toHaveCount(1);
	await turn(page, 'tags', 'place');
	await expect(page.locator('[data-gallery] [data-tile]')).not.toHaveCount(1);
});

test('several words are chosen for one tag with the keys alone', async ({ page }) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await word(page, 0, 1).click();
	await expectChosen(page, 'den');
	await page.keyboard.press('Shift+ArrowRight');
	await expectChosen(page, 'den 29/1882.');
	await page.keyboard.press('Shift+ArrowLeft');
	await expectChosen(page, 'den');
	await page.keyboard.press('Shift+ArrowRight');
	await tagAs(page, 'Date');
	await expect
		.poll(() => tagged(lines(page).first()))
		.toEqual(['date den', 'date  ', 'date 29/1882']);
});
