import type { Page } from '@playwright/test';
import { chosenLine, expect, lines, numbers, openExample, test, theLetter } from './fixtures.ts';

const regions = (page: Page) =>
	page.getByRole('tree', { name: 'What was read' }).locator('[role=treeitem][aria-level="1"]');

const zoom = (page: Page) => page.getByRole('status', { name: 'Zoom level' });

test('regions, words and attention are shown together, and stay as they were left', async ({
	page,
}) => {
	await openExample(page, 1);
	await page.getByRole('button', { name: 'Layers' }).click();
	const layers = page.getByRole('dialog', { name: 'Layers' });
	await expect(layers.getByRole('switch', { name: 'Regions' })).toBeChecked();
	await layers.getByRole('switch', { name: 'Words' }).click();
	await layers.getByRole('switch', { name: 'Attention' }).click();
	for (const name of ['Regions', 'Words', 'Attention']) {
		await expect(layers.getByRole('switch', { name })).toBeChecked();
	}
	await page.keyboard.press('b');
	await expect(layers.getByRole('switch', { name: 'Regions' })).not.toBeChecked();

	await page.reload();
	await page.getByRole('button', { name: 'Layers' }).click();
	await expect(layers.getByRole('switch', { name: 'Regions' })).not.toBeChecked();
	await expect(layers.getByRole('switch', { name: 'Words' })).toBeChecked();
	await expect(layers.getByRole('switch', { name: 'Attention' })).toBeChecked();
});

for (const [window, opener, role, name, tip] of [
	['Read with', /^Reads on/, 'link', /^About the model/, 'Its page on'],
	['Export', 'Export', 'button', 'Print', 'Ctrl+P'],
	['Layers', 'Layers', 'button', 'Words: colour', 'Words: colour'],
] as const) {
	test(`a tip in the window “${window}” lies in front of it`, async ({ page }) => {
		await openExample(page, 1);
		await page.getByRole('button', { name: opener }).click();
		await page.getByRole('dialog', { name: window }).getByRole(role, { name }).first().hover();
		const shown = page.getByRole('tooltip');
		await expect(shown).toContainText(tip);
		// It is not pressed, only looked whether it could be: not where anything lies over it.
		await shown.click({ trial: true });
	});
}

test('each page has its own regions over it, also when it is turned before its picture has come', async ({
	page,
}) => {
	await page.route('**/examples/*.jpg', async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 300));
		await route.continue();
	});
	await openExample(page, 1);
	for (const heading of ['2 left', '2 right', '3', '4', '5 left', '5 right', '6']) {
		await page.keyboard.press('ArrowRight');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Examples, Page ${heading}`);
	}
	await expect(numbers(page)).toHaveCount(await regions(page).count());
	for (const heading of ['5 right', '5 left', '4']) {
		await page.keyboard.press('ArrowLeft');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Examples, Page ${heading}`);
		await expect(numbers(page)).toHaveCount(await regions(page).count());
	}
});

test('a word that is pressed on the page chooses its line in the text', async ({ page }) => {
	const { lines: read, groups } = await theLetter();
	const { bbox: word } = read[4]!.words.find(({ text }) => text === 'sända')!;
	const region = groups[0]!.rect;
	await openExample(page, 1);
	// The frame of the region, which is chosen by its number, tells where on the screen the picture is.
	await numbers(page).click();
	const frame = (await page.getByTestId('box-frame').boundingBox())!;
	const scale = frame.width / region.w;
	await page.mouse.click(
		frame.x + (word.x + word.w / 2 - region.x) * scale,
		frame.y + (word.y + word.h / 2 - region.y) * scale,
	);
	await expect(chosenLine(page)).toHaveCount(1);
	await expect(chosenLine(page)).toContainText('sända eder bref');
});

test('the keys for zooming work wherever one is on the page, but not where one writes', async ({
	page,
}) => {
	await openExample(page, 1);
	const fitted = await zoom(page).innerText();
	await lines(page).nth(3).click();
	await page.keyboard.press('1');
	await expect(zoom(page)).toHaveText('100%');
	await page.keyboard.press('0');
	await expect(zoom(page)).toHaveText(fitted);
	await page.keyboard.press('1');
	await expect(zoom(page)).toHaveText('100%');

	const search = page.getByRole('searchbox', { name: 'Search the page' });
	await search.click();
	await page.keyboard.type('0');
	await expect(search).toHaveValue('0');
	await expect(zoom(page)).toHaveText('100%');
	await search.blur();
	await page.keyboard.press('+');
	await expect(zoom(page)).toHaveText('125%');
});

test('a frame that Escape has let go of is not read, and chooses nothing', async ({ page }) => {
	await openExample(page, 1);
	const stage = (await page.getByTestId('page-stage').boundingBox())!;
	const middle = stage.x + stage.width / 2;
	await page.getByRole('radio', { name: 'Read a region' }).click();
	await page.mouse.move(middle - 60, stage.y + 200);
	await page.mouse.down();
	await page.mouse.move(middle + 60, stage.y + 300, { steps: 5 });
	await page.keyboard.press('Escape');
	await page.mouse.up();
	await expect(chosenLine(page)).toHaveCount(0);
	await expect(page.getByRole('alertdialog')).toHaveCount(0);
	await expect(lines(page)).toHaveCount(17);
});

test('with Tab a person goes from line to line, and corrects each', async ({ page }) => {
	await openExample(page, 1);
	await lines(page).nth(2).getByText('Hå', { exact: true }).dblclick();
	await page.keyboard.type('Må');
	await page.keyboard.press('Tab');
	await page.keyboard.type(' ek');
	await page.keyboard.press('Enter');
	await expect(lines(page).nth(2)).toContainText('Må godt är min önskan');
	const [next] = (await theLetter()).lines.slice(3);
	await expect(lines(page).nth(3)).toContainText(`${next!.text} ek`);
});

test('the Tab key leads out of the text after its last button, and nothing brings it back', async ({
	page,
}) => {
	await openExample(page, 1);
	await lines(page).last().click();
	for (const name of ['Copy the line', 'Correct the line', 'Mark the page as checked']) {
		await page.keyboard.press('Tab');
		await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
	}
	await page.keyboard.press('Tab');
	const hasNothing = await page.evaluate(async () => {
		// What the app does about a key is done when the page has been drawn after it.
		for (let i = 0; i < 2; i++) await new Promise((drawn) => requestAnimationFrame(drawn));
		return document.activeElement === document.body;
	});
	expect(hasNothing).toBe(true);
});

test('a correction is undone and done again', async ({ page }) => {
	await openExample(page, 1);
	await lines(page).nth(2).getByText('Hå', { exact: true }).dblclick();
	await page.keyboard.type('Må');
	await page.keyboard.press('Enter');
	await expect(lines(page).nth(2)).toContainText('Må godt är min önskan');
	await page.keyboard.press('Control+z');
	await expect(lines(page).nth(2)).toContainText('Hå godt är min önskan');
	await page.keyboard.press('Control+Shift+z');
	await expect(lines(page).nth(2)).toContainText('Må godt är min önskan');
});
