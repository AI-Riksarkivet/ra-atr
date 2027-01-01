import { copyFile, writeFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import {
	chosenLine,
	expect,
	lines,
	numbers,
	openExample,
	openFiles,
	saveAs,
	scan,
	test,
	theLetter,
	turn,
	type Box,
} from './fixtures.ts';

const regions = (page: Page) =>
	page.getByRole('tree', { name: 'What was read' }).locator('[role=treeitem][aria-level="1"]');

test('the lines are sorted within their regions, and the next page is as it is read', async ({
	page,
}) => {
	await openExample(page, '2-right');
	const head = page.getByRole('group', { name: 'Sort the lines' });
	const rows = page.getByRole('tree', { name: 'What was read' }).getByRole('treeitem');
	await head.getByRole('button', { name: 'Confidence' }).click();
	await expect(regions(page)).toHaveCount(3);
	await expect(rows.first()).toHaveAccessibleName(/^1 Text/);
	await expect(rows.nth(1)).toHaveAccessibleName(/^Svensson,, 77 % sure/);
	await expect(rows.nth(2)).toHaveAccessibleName(/^fade partier zink/);
	// A line that is found right stays where it is, and the next unsure one is chosen.
	await rows.nth(2).click();
	await page.keyboard.press('k');
	await expect(rows.nth(2)).toHaveAccessibleName(/^fade partier zink.*checked/);
	await head.getByRole('button', { name: 'Line' }).click();
	await expect(rows.nth(2)).toHaveAccessibleName(/line 2$/);
	await head.getByRole('button', { name: 'Confidence' }).click();
	await page.getByRole('link', { name: 'The next page' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Examples, Page 3');
	await expect(head.getByRole('button', { name: 'Line' })).toHaveAttribute('aria-pressed', 'true');
});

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

const meet = async (one: Locator, other: Locator): Promise<boolean> => {
	const [a, b] = await Promise.all([one.boundingBox(), other.boundingBox()]);
	if (!a || !b) return false;
	const beside = a.x + a.width <= b.x || b.x + b.width <= a.x;
	return !beside && a.y < b.y + b.height && b.y < a.y + a.height;
};

test('a notice leaves the buttons of a window free', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await openExample(page, 1);
	const notice = page.getByRole('region', { name: /^Notices/ }).getByRole('listitem');
	/**
	 * It comes in from below, and is measured once it is there. With the pointer over it a notice stays, which else can be
	 * gone before a busy computer has drawn it at its place. It is not pressed, only looked whether it could be.
	 */
	const hasCome = async () => {
		await notice.dispatchEvent('mousemove');
		await expect(notice).toHaveAttribute('data-mounted', 'true');
		// WebKit lists an animation that is finished until it draws again.
		const moves = (it: HTMLElement) =>
			it.getAnimations().some(({ playState }) => playState !== 'finished');
		await expect.poll(() => notice.evaluate(moves)).toBe(false);
		await notice.click({ trial: true });
	};

	const copy = page.getByRole('button', { name: 'Copy all the text' });
	await copy.click();
	await expect(copy.locator('[data-tick]')).toHaveCount(1);
	await expect(copy.locator('[data-tick]')).toHaveCount(0);
	await hasCome();
	await page.getByRole('button', { name: 'Export' }).click();
	const save = page.getByRole('button', { name: 'Save the file' });
	await expect(save).toBeVisible();
	await hasCome();
	expect(await meet(notice, save)).toBe(false);

	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Close the notice' }).click();
	await expect(notice).toBeHidden();
	await page.getByRole('button', { name: 'Help' }).click();
	await page.getByRole('menuitem', { name: 'Log' }).click();
	const log = page.getByRole('dialog', { name: 'Log' });
	await log.getByRole('button', { name: 'Copy' }).click();
	await hasCome();
	expect(await meet(notice, log.getByRole('button', { name: 'Report a problem' }))).toBe(false);
});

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

/** Presses on the letter's page where this is on its scan. */
async function pressOnLetter(page: Page, { x, y, w, h }: Box): Promise<void> {
	const region = (await theLetter()).groups[0]!.rect;
	// The frame of the region, which is chosen by its number, tells where on the screen the picture is.
	await numbers(page).click();
	const frame = (await page.getByTestId('box-frame').boundingBox())!;
	const scale = frame.width / region.w;
	await page.mouse.click(
		frame.x + (x + w / 2 - region.x) * scale,
		frame.y + (y + h / 2 - region.y) * scale,
	);
}

test('a word that is pressed on the page chooses its line in the text', async ({ page }) => {
	const { lines: read } = await theLetter();
	const { bbox: word } = read[4]!.words.find(({ text }) => text === 'sända')!;
	await openExample(page, 1);
	await pressOnLetter(page, word);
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
	await page.getByRole('radio', { name: 'Draw a region' }).click();
	await page.mouse.move(middle - 60, stage.y + 200);
	await page.mouse.down();
	await page.mouse.move(middle + 60, stage.y + 300, { steps: 5 });
	await page.keyboard.press('Escape');
	await page.mouse.up();
	await expect(chosenLine(page)).toHaveCount(0);
	await expect(page.getByRole('alertdialog')).toHaveCount(0);
	await expect(lines(page)).toHaveCount(17);
});

test('a person writes a region themselves, line by line, and no model is asked', async ({
	page,
}) => {
	await openExample(page, 1);
	const before = await lines(page).count();
	const stage = (await page.getByTestId('page-stage').boundingBox())!;
	const middle = stage.x + stage.width / 2;
	// Choosing what the frame is for takes up the tool, too.
	await page.getByRole('button', { name: 'What to do with the frame' }).click();
	await page.getByRole('menuitemradio', { name: 'Write it yourself' }).click();
	await expect(page.getByRole('radio', { name: 'Draw a region' })).toBeChecked();
	await expect(page.getByRole('menu')).toHaveCount(0);
	await page.mouse.move(middle - 60, stage.y + 200);
	await page.mouse.down();
	await page.mouse.move(middle + 60, stage.y + 300, { steps: 5 });
	await page.mouse.up();
	await page.keyboard.type('Första raden');
	await page.keyboard.press('Shift+Enter');
	await page.keyboard.type('Andra raden');
	await page.keyboard.press('Enter');
	await expect(lines(page)).toHaveCount(before + 2);
	await expect(lines(page).nth(-2)).toContainText('Första raden');
	await expect(lines(page).last()).toContainText('Andra raden');
	await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('with Tab a person goes from line to line, and corrects each', async ({ page }) => {
	await openExample(page, 1);
	await lines(page).nth(1).getByText('Ålstrade', { exact: true }).dblclick();
	await page.keyboard.type('Älskade');
	await page.keyboard.press('Tab');
	await page.keyboard.type(' ek');
	await page.keyboard.press('Enter');
	await expect(lines(page).nth(1)).toContainText('Älskade Systersamt Svåger');
	const [next] = (await theLetter()).lines.slice(2);
	await expect(lines(page).nth(2)).toContainText(`${next!.text} ek`);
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

test('K held down says of one line only that it is right', async ({ page }) => {
	await openExample(page, 1);
	await page.keyboard.press('k');
	await expect(chosenLine(page)).toHaveAccessibleName(/, line 1$/);
	for (let i = 0; i < 5; i++) {
		await page.keyboard.down('k');
		// A keyboard sends the next one after some 30 ms. The app leaves out those that come before the last one is drawn.
		await page.evaluate(
			() => new Promise((next) => requestAnimationFrame(() => setTimeout(next, 30))),
		);
	}
	await page.keyboard.up('k');
	await expect(chosenLine(page)).toHaveAccessibleName(/, line 2$/);
	await page.keyboard.press('k');
	await expect(chosenLine(page)).toHaveAccessibleName(/, line 3$/);
});

test('K goes through the unsure lines of a volume, and says so before it leaves a page', async ({
	page,
}) => {
	await openExample(page, 1);
	const notices = page.getByRole('region', { name: /^Notices/ });
	for (const number of [1, 2, 3, 4, 6]) {
		await page.keyboard.press('k');
		await expect(chosenLine(page)).toHaveAccessibleName(new RegExp(`, line ${number}$`));
	}
	await page.keyboard.press('k');
	await expect(notices).toContainText('No unsure line is left on this page');
	await expect(notices).toContainText(
		'Press K again to go on to page 2, where 4 lines are unsure.',
	);
	await expect(page).toHaveURL(/page=1$/);

	await page.keyboard.press('k');
	await expect(page).toHaveURL(/page=2$/);
	await expect(chosenLine(page)).toContainText('pets omkring 300');
	await expect(chosenLine(page)).toBeInViewport();
	await expect(notices).not.toContainText('No unsure line');
});

test('a line is divided at the cursor, and joined again, as in any other text', async ({
	page,
}) => {
	await openExample(page, 1);
	await lines(page).nth(4).getByText('jag', { exact: true }).dblclick();
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('Shift+Enter');
	await expect(lines(page)).toHaveCount(18);
	await expect(lines(page).nth(4)).toContainText('att sända eder bref,');
	const field = page.getByRole('textbox', { name: 'Correct the line' });
	await expect(field).toHaveValue('jag har');
	await page.keyboard.press('Backspace');
	await expect(field).toHaveValue('att sända eder bref, jag har');
	// The cursor is where the two meet.
	await page.keyboard.type('och ');
	await page.keyboard.press('Enter');
	await expect(lines(page)).toHaveCount(17);
	await expect(lines(page).nth(4)).toContainText('att sända eder bref, och jag har');
});

test('a line that is missing is written, found on the page and saved', async ({ page }) => {
	const { lines: read } = await theLetter();
	const missing = read[3]!;
	await openExample(page, 1);
	await lines(page).nth(3).click();
	await page.keyboard.press('Delete');
	await expect(lines(page)).toHaveCount(16);

	await lines(page).nth(2).dblclick();
	await page.keyboard.press('End');
	await page.getByRole('button', { name: 'Start a new line here' }).click();
	await expect(page.getByRole('img', { name: 'The line on the page' })).toBeVisible();
	await page.keyboard.type(missing.text);
	await page.keyboard.press('Enter');
	await expect(lines(page)).toHaveCount(17);
	await expect(lines(page).nth(3)).toContainText(missing.text);

	// Its words are looked for on the scan once it is written. Those that are found lead there from the text, and back.
	await expect(lines(page).nth(3).locator('[data-word]')).toHaveCount(missing.words.length);
	await pressOnLetter(page, missing.words.find(({ text }) => text === 'göra')!.bbox);
	await page.keyboard.press('e');
	await page.keyboard.type('göra om');
	await page.keyboard.press('Enter');
	const written = 'jag får återigen göra om försöket';
	await expect(lines(page).nth(3)).toContainText(written);

	const { content } = await saveAs(page, 'Plain text');
	expect(content.toString()).toContain(`${read[2]!.text}\n${written}\n${read[4]!.text}`);
	await page.keyboard.press('Escape');
	// The word, the line, and what was taken away before.
	for (const count of [17, 16, 17]) {
		await page.keyboard.press('Control+z');
		await expect(lines(page)).toHaveCount(count);
	}
	await expect(lines(page).nth(3)).toContainText(missing.text);
});

test('a line is written at the end of a region, from its menu', async ({ page }) => {
	await openExample(page, 1);
	const list = page.getByRole('tree', { name: 'What was read' });
	await list.getByRole('button', { name: /^More for/ }).click();
	// The second press of a double click comes when the menu is on its way, or gone, and the pointer moves on. Here it is
	// slow, so that what lay behind the menu would get it.
	const entry = page.getByRole('menuitem', { name: 'Write a line' });
	const { x, y } = (await entry.boundingBox())!;
	await entry.dblclick({ position: { x: 20, y: 10 }, delay: 150 });
	await page.mouse.move(x + 24, y + 12);
	await expect(page.getByRole('menu')).toHaveCount(0);
	await expect(page.getByRole('textbox', { name: 'Correct the line' })).toBeFocused();
	await page.keyboard.type('Eder tillgifne');
	await page.keyboard.press('Enter');
	await expect(lines(page)).toHaveCount(18);
	await expect(lines(page).last()).toContainText('Eder tillgifne');
});

test('a region is given a name, from its menu', async ({ page }) => {
	await openExample(page, 1);
	await regions(page)
		.first()
		.getByRole('button', { name: /^More for/ })
		.click();
	// While the menu fades out the pointer goes over the entry that leads to another one, and rests there.
	const { x, y } = (await page.getByRole('menuitem', { name: 'Kind of region' }).boundingBox())!;
	await page.getByRole('menuitem', { name: 'Rename' }).click();
	await page.mouse.move(x + 20, y + 10);
	await page.mouse.move(x + 24, y + 12);
	const other = page.getByRole('menuitemradio').first();
	await expect(other.waitFor({ timeout: 500 })).rejects.toThrow('Timeout');
	await expect(page.getByRole('menu')).toHaveCount(0);
	await expect(page.getByRole('textbox', { name: 'Rename' })).toBeFocused();
	await page.keyboard.type('To my sister');
	await page.keyboard.press('Enter');
	await expect(regions(page).first()).toHaveAccessibleName(/^1 To my sister/);
});

test('a person says what a region is and when it is read, and the file has it so', async ({
	page,
}) => {
	await openExample(page, '2-right');
	const more = regions(page)
		.nth(1)
		.getByRole('button', { name: /^More for/ });
	await more.click();
	await page.getByRole('menuitem', { name: 'Kind of region' }).click();
	await page.getByRole('menuitemradio', { name: 'Marginal note' }).click();
	await expect(regions(page).nth(1)).toHaveAccessibleName(/^2 Marginal note/);
	await expect(page.getByTestId('box-bar')).toContainText('2 · Marginal note');

	await more.click();
	await page.getByRole('menuitem', { name: 'Earlier in the text' }).click();
	await expect(regions(page).first()).toHaveAccessibleName(/^1 Marginal note/);
	await expect(page.getByTestId('box-bar')).toContainText('1 · Marginal note');

	const { content } = await saveAs(page, 'PAGE XML');
	const [first, second] = content.toString().split('<TextRegion ').slice(1);
	expect(first).toContain('type="marginalia"');
	expect(first).toContain('No 7.');
	expect(second).toContain('Svensson,');
	await page.keyboard.press('Control+z');
	await expect(regions(page).nth(1)).toHaveAccessibleName(/^2 Marginal note/);
	await page.keyboard.press('Control+z');
	await expect(regions(page).nth(1)).toHaveAccessibleName(/^2 Text/);
});

test('the regions are put in order by pressing them, or by where they stand', async ({
	page,
}, info) => {
	// Two columns, which a file has row by row.
	const picture = info.outputPath('columns.jpg');
	await copyFile(scan('letter-1882'), picture);
	const region = (text: string, x: number, y: number) => {
		const coords = `<Coords points="${x},${y} ${x + 600},${y} ${x + 600},${y + 900} ${x},${y + 900}"/>`;
		return `<TextRegion id="${text}">${coords}<TextLine id="${text}-1">${coords}<TextEquiv><Unicode>${text}</Unicode></TextEquiv></TextLine></TextRegion>`;
	};
	const xml = info.outputPath('columns.xml');
	await writeFile(
		xml,
		`<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"><Page imageFilename="columns.jpg" imageWidth="1511" imageHeight="2413">${region('Ett', 100, 200)}${region('Tre', 800, 200)}${region('Två', 100, 1300)}${region('Fyra', 800, 1300)}</Page></PcGts>`,
	);
	await openFiles(page, picture, xml);
	const order = (...texts: string[]) => expect(lines(page)).toContainText(texts);
	await order('Ett', 'Tre', 'Två', 'Fyra');

	const bar = page.locator('[data-stage-bar]');
	const chips = page.getByTestId('block-chips').locator('[data-block]');
	const start = async () => {
		await regions(page)
			.first()
			.getByRole('button', { name: /^More for/ })
			.click();
		await page.getByRole('menuitem', { name: 'Put the regions in order' }).click();
		await expect(bar).toContainText('0 of 4');
		// While the menu closes, nothing but it can be pressed.
		await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none');
	};
	await start();
	// It stands in the tool bar, and hides nothing of the page.
	const under = (await bar.boundingBox())!;
	expect(under.y + under.height).toBeLessThan(
		(await page.getByTestId('image-stage').boundingBox())!.y,
	);
	await chips.nth(3).click();
	await order('Fyra', 'Ett', 'Tre', 'Två');
	await expect(bar).toContainText('1 of 4');
	// On the page itself, in the region "Två".
	const stage = (await page.getByTestId('page-stage').boundingBox())!;
	const from = (await chips.nth(3).boundingBox())!;
	await page.mouse.click(from.x + 40, Math.min(from.y + 90, stage.y + stage.height - 60));
	await order('Fyra', 'Två', 'Ett', 'Tre');
	await expect(bar).toContainText('2 of 4');
	await bar.getByRole('button', { name: 'Done' }).click();
	await expect(bar).toHaveCount(0);
	await page.keyboard.press('Control+z');
	await order('Ett', 'Tre', 'Två', 'Fyra');

	await start();
	await chips.last().click();
	await bar.getByRole('button', { name: 'Cancel' }).click();
	await expect(bar).toHaveCount(0);
	await order('Ett', 'Tre', 'Två', 'Fyra');

	await start();
	await bar.getByRole('button', { name: 'Sort by place' }).click();
	await page.keyboard.press('Escape');
	await expect(bar).toHaveCount(0);
	await order('Ett', 'Två', 'Tre', 'Fyra');
});

test('the keys move a region, or a line in it, and go on with it', async ({ page }) => {
	await openExample(page, '2-right');
	const inTurn = () =>
		regions(page).evaluateAll((all) => all.map((row) => /, (\d+) line/.exec(row.ariaLabel!)![1]));
	await expect.poll(inTurn).toEqual(['19', '4', '17']);
	// The menu gives the keyboard back to its button, which opens it with the same arrow but for the Alt key.
	await regions(page)
		.first()
		.getByRole('button', { name: /^More for/ })
		.click();
	await page.getByRole('menuitem', { name: 'Later in the text' }).click();
	await expect.poll(inTurn).toEqual(['4', '19', '17']);
	await expect(page.getByRole('menu')).toHaveCount(0);
	await page.keyboard.press('Alt+ArrowDown');
	await expect.poll(inTurn).toEqual(['4', '17', '19']);
	await expect(regions(page).nth(2)).toBeFocused();
	await page.keyboard.press('Alt+ArrowUp');
	await page.keyboard.press('Alt+ArrowUp');
	await expect.poll(inTurn).toEqual(['19', '4', '17']);
	await expect(regions(page).first()).toBeFocused();

	// Two regions that are one text become one, and are two again when that is taken back.
	await regions(page)
		.nth(1)
		.getByRole('button', { name: /^More for/ })
		.click();
	await page.getByRole('menuitem', { name: 'Join with the region before' }).click();
	await expect.poll(inTurn).toEqual(['23', '17']);
	await expect(regions(page).first()).toBeFocused();
	await page.keyboard.press('ControlOrMeta+z');
	await expect.poll(inTurn).toEqual(['19', '4', '17']);

	await lines(page).nth(1).click();
	await page.keyboard.press('Alt+ArrowUp');
	await expect(lines(page).first()).toContainText('som jemväl');
	await expect(lines(page).nth(1)).toContainText('Svensson,');
	await expect(chosenLine(page)).toContainText('som jemväl');
	await expect(chosenLine(page)).toBeFocused();

	// The buttons for how the text is shown move with the arrows as well, but not with Alt.
	await page.getByRole('radio', { name: 'Formatted' }).click();
	const text = page.locator('[data-text-list]');
	await expect(text).toHaveText(/^\s*som jemväl/);
	await page.keyboard.press('Alt+ArrowDown');
	await expect(text).toHaveText(/^\s*Svensson,/);
});

test('a correction that is undone comes into view, wherever the text has been moved to', async ({
	page,
}) => {
	await openExample(page, 2);
	await lines(page).nth(1).dblclick();
	await page.keyboard.type(' ');
	await page.keyboard.press('Enter');
	await lines(page)
		.last()
		.evaluate((line) => line.scrollIntoView());
	await expect(lines(page).nth(1)).not.toBeInViewport();
	await page.keyboard.press('Control+z');
	await expect(lines(page).nth(1)).toBeInViewport();
});

test('a correction is undone and done again', async ({ page }) => {
	await openExample(page, 1);
	await lines(page).nth(1).getByText('Ålstrade', { exact: true }).dblclick();
	await page.keyboard.type('Älskade');
	await page.keyboard.press('Enter');
	await expect(lines(page).nth(1)).toContainText('Älskade Systersamt Svåger');
	await page.keyboard.press('Control+z');
	await expect(lines(page).nth(1)).toContainText('Ålstrade Systersamt Svåger');
	await page.keyboard.press('Control+Shift+z');
	await expect(lines(page).nth(1)).toContainText('Älskade Systersamt Svåger');
});

test('an unsure word shows what else it may be, and a press or a key takes it', async ({
	page,
}) => {
	await openExample(page, 1);
	const first = lines(page).first();
	await expect(first.getByText('Mommouth', { exact: true })).toHaveAttribute(
		'aria-description',
		/It may be Monmouth/,
	);
	await first.getByText('Mommouth', { exact: true }).dblclick();
	const field = page.getByRole('textbox', { name: 'Correct the line' });
	const words = page.getByRole('group', { name: 'Unsure word, choose:' });
	const pressed = words.locator('[aria-pressed=true]');
	await expect(pressed).toHaveText('Mommouth');
	await words.getByRole('button', { name: 'Monmouth' }).click();
	await expect(field).toHaveValue('Monmouth den 29/1882.');
	await expect(pressed).toHaveText('Monmouth');
	// The key goes on to the next one, which is the word as it was read, and the one after that.
	await expect(field).toBeFocused();
	await page.keyboard.press('Alt+ArrowDown');
	await expect(field).toHaveValue('Mommouth den 29/1882.');
	await page.keyboard.press('Alt+ArrowDown');
	await expect(field).toHaveValue('Monmouth den 29/1882.');

	// At a word that the model was sure of there is nothing to choose, and the buttons below stay where they are.
	const save = page.getByRole('button', { name: 'Save', exact: true });
	const place = await save.boundingBox();
	await page.keyboard.press('End');
	await expect(words).toBeHidden();
	expect(await save.boundingBox()).toEqual(place);
	// From there the same key leads to the word that is in doubt, and changes nothing yet.
	await expect(page.getByRole('button', { name: 'Go to the unsure word' })).toBeVisible();
	await page.keyboard.press('Alt+ArrowDown');
	await expect(pressed).toHaveText('Monmouth');
	await expect(field).toHaveValue('Monmouth den 29/1882.');
	await page.keyboard.press('End');
	await page.getByRole('button', { name: 'Go to the unsure word' }).click();
	await expect(pressed).toHaveText('Monmouth');
	await expect(field).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(first).toContainText('Monmouth den 29/1882.');
	// A person has written it: it is in no doubt any more.
	await first.getByText('Monmouth', { exact: true }).dblclick();
	await expect(field).toBeVisible();
	await expect(words).toBeHidden();
});

test('the filter and the tags have one place beside the page, and a filter holds while it is shut', async ({
	page,
}) => {
	await openExample(page, 1);
	const filter = page.locator('[data-text-filter]');
	const tags = page.locator('[data-tags]');
	await page.locator('[data-action=filter]').click();
	await turn(page, 'states', 'unsure');
	await expect(lines(page)).toHaveCount(5);
	await page.getByRole('button', { name: 'Tags', exact: true }).click();
	await expect(tags).toBeVisible();
	await expect(filter).toBeHidden();
	await expect(lines(page)).toHaveCount(5);
	await page.locator('[data-action=filter]').click();
	await expect(filter).toBeVisible();
	await expect(tags).toBeHidden();
});

test('what can be done with a word that was searched for stands below its lines, and in view however many they are', async ({
	page,
}) => {
	await openExample(page, 2);
	const search = page.getByRole('searchbox', { name: 'Search the page' });
	const below = page.locator('[data-action=similar]');
	await search.fill('en | sven');
	await expect(below).toBeInViewport({ ratio: 1 });
	// The find that one goes to is not behind that row.
	for (let i = 0; i < 20; i++) await page.keyboard.press('Enter');
	const line = await chosenLine(page).boundingBox();
	const button = await below.boundingBox();
	expect(line!.y + line!.height).toBeLessThanOrEqual(button!.y);

	await search.fill('zebra');
	const similar = await below.boundingBox();
	const all = await page.getByRole('button', { name: 'Show all', exact: true }).boundingBox();
	expect(similar!.y).toBe(all!.y);
});

test('while a part of the page is in view its small picture shows which, and moves the page', async ({
	page,
}) => {
	await openExample(page, 1);
	const map = page.getByTestId('minimap');
	const part = map.locator('[data-seen]');
	await expect(zoom(page)).not.toHaveText('');
	await expect(map).toHaveCount(0);

	await page.keyboard.press('1');
	await expect(zoom(page)).toHaveText('100%');
	await expect(part).toBeVisible();
	const { x, y, width, height } = (await map.boundingBox())!;
	const middle = async () => {
		const box = (await part.boundingBox())!;
		return { x: (box.x + box.width / 2 - x) / width, y: (box.y + box.height / 2 - y) / height };
	};
	// A press goes there, and a pull takes the page along. The link that it lies in leads nowhere meanwhile.
	await page.mouse.click(x + width * 0.5, y + height * 0.75);
	await expect.poll(async () => (await middle()).y).toBeCloseTo(0.75, 1);
	await page.mouse.move(x + width * 0.5, y + height * 0.75);
	await page.mouse.down();
	await page.mouse.move(x + width * 0.5, y + height * 0.4, { steps: 5 });
	await page.mouse.up();
	await expect.poll(async () => (await middle()).y).toBeCloseTo(0.4, 1);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Examples, Page 1');

	await page.keyboard.press('0');
	await expect(map).toHaveCount(0);
});

test('the magnifying glass is there when it is asked for, and for as long as its key is held', async ({
	page,
}) => {
	await openExample(page, 1);
	const glass = page.getByTestId('lens');
	const button = page.getByRole('button', { name: 'Magnifier' });
	const stage = (await page.getByTestId('page-stage').boundingBox())!;
	const overThePage = () =>
		page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2, { steps: 3 });
	await overThePage();
	await expect(glass).toHaveCount(0);

	await button.click();
	await expect(button).toHaveAttribute('aria-pressed', 'true');
	await overThePage();
	await expect(glass).toBeVisible();
	const at = (await glass.boundingBox())!;
	expect(at.x + at.width / 2).toBeCloseTo(stage.x + stage.width / 2, -1);
	// Its cross takes the place of the arrow, which would run ahead of it. On a button the arrow is back.
	const arrow = () =>
		page.evaluate(
			([x, y]) => getComputedStyle(document.elementFromPoint(x!, y!)!).cursor,
			[at.x + at.width / 2, at.y + at.height / 2],
		);
	expect(await arrow()).toBe('none');
	await button.hover();
	await expect(glass).toHaveCount(0);
	await overThePage();
	await page.keyboard.press('z');
	await expect(glass).toHaveCount(0);
	await expect(button).toHaveAttribute('aria-pressed', 'false');

	await page.keyboard.down('z');
	await expect(glass).toBeVisible();
	await page.waitForTimeout(500);
	await page.keyboard.up('z');
	await expect(glass).toHaveCount(0);

	// Where a frame is to begin is aimed at with it, and then it is out of the way.
	await button.click();
	await page.getByRole('radio', { name: 'Draw a region' }).click();
	await overThePage();
	await expect(glass).toBeVisible();
	await page.mouse.down();
	await page.mouse.move(stage.x + stage.width / 2 + 60, stage.y + stage.height / 2 + 60, {
		steps: 3,
	});
	await expect(glass).toHaveCount(0);
	await page.keyboard.press('Escape');
	await page.mouse.up();
});

test('the page stays as it is while the pointer passes over it', async ({ page }) => {
	// The writing behind the page stands still: what changes then is the page.
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await openExample(page, 1);
	const stage = page.getByTestId('image-stage');
	await expect(stage).toHaveAttribute('data-picture', /x/);
	await page.keyboard.press('a');
	const { x, y, width, height } = (await stage.boundingBox())!;
	const [wide, high] = (await stage.getAttribute('data-picture'))!.split('x').map(Number);
	const middle = { x: x + width / 2, y: y + height / 2 };
	// The lower lines of the page, while the pointer is among the upper ones.
	const clip = {
		x: middle.x - wide! * 0.2,
		y: middle.y + high! * 0.1,
		width: wide! * 0.4,
		height: high! * 0.15,
	};
	await page.mouse.move(middle.x, middle.y - high! * 0.3);
	let before = await page.screenshot({ clip });
	await expect
		.poll(async () => {
			const last = before;
			before = await page.screenshot({ clip });
			return before.equals(last);
		})
		.toBe(true);
	for (let i = 1; i <= 12; i++) {
		await page.mouse.move(middle.x, middle.y - high! * (0.3 - 0.02 * i));
		await page.waitForTimeout(100);
		expect((await page.screenshot({ clip })).equals(before), `step ${i}`).toBe(true);
	}
});
