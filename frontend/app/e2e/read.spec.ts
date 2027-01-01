import type { Page } from '@playwright/test';
import {
	connect,
	expect,
	lines,
	openExample,
	openFiles,
	scan,
	test,
	theLetter,
} from './fixtures.ts';

const tools = (page: Page) => page.getByRole('toolbar', { name: 'Tools' });

/** Draws a frame over the upper part of the page, five times as wide as it is high. */
async function drawFrame(page: Page): Promise<void> {
	const stage = (await page.getByTestId('page-stage').boundingBox())!;
	const [left, top] = [stage.x + stage.width / 2 - 150, stage.y + 60];
	await page.getByRole('radio', { name: 'Draw a region' }).click();
	await page.mouse.move(left, top);
	await page.mouse.down();
	await page.mouse.move(left + 300, top + 60, { steps: 5 });
	await page.mouse.up();
}

const sizeOf = (page: Page, picture: string) =>
	page.evaluate(async (address) => {
		const image = new Image();
		image.src = address;
		await image.decode();
		return { width: image.naturalWidth, height: image.naturalHeight };
	}, picture);

test('a page of one’s own is read by the model of a server while its text comes in, and is kept', async ({
	page,
	server,
}) => {
	await openFiles(page, scan('letter-1882'));
	await connect(page, server);
	server.pause = 150;
	await tools(page).getByRole('button', { name: 'Read the page' }).click();
	await expect(lines(page).first()).toContainText('A letter');
	// One button that stops it, not another beside the model.
	await expect(page.getByRole('button', { name: /^Stop/ })).toHaveCount(1);
	await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
	await expect(lines(page).last()).toContainText('Oluf Pehrsson');
	await expect(page.getByRole('button', { name: 'Read again', exact: true })).toBeVisible();
	expect(server.asked).toHaveLength(1);
	expect(server.asked[0]!.words).toContain('Read the text on this page');

	await page.reload();
	await expect(lines(page).last()).toContainText('Oluf Pehrsson');
});

test('a button that waits says so, stays as wide as it is, and is pressed only once', async ({
	page,
	server,
}) => {
	let answer = () => {};
	const isAnswered = new Promise<void>((resolve) => (answer = resolve));
	let asked = 0;
	await page.route(`${server.address}/**`, async (route) => {
		asked++;
		await isAnswered;
		await route.continue();
	});
	await openExample(page, 1);
	await page.getByRole('button', { name: /^Reads on/ }).click();
	const dialog = page.getByRole('dialog', { name: 'Read with' });
	await dialog.getByRole('tab', { name: 'On a server' }).click();
	const own = dialog.getByRole('region', { name: 'Read pages' });
	await own.getByRole('textbox', { name: 'Address' }).fill(server.address);
	const button = own.locator('button[type=submit]');
	await expect(button).toHaveAccessibleName('Connect');
	const { width } = (await button.boundingBox())!;

	await button.click();
	await expect(button).toHaveAccessibleName('Connecting');
	await expect(button).toHaveAttribute('aria-busy', 'true');
	await expect(button).toBeFocused();
	expect((await button.boundingBox())!.width).toBeCloseTo(width, 0);
	await expect.poll(() => asked).toBeGreaterThan(0);
	const once = asked;
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	expect(asked).toBe(once);

	answer();
	await expect(own.getByRole('button', { name: 'Disconnect' })).toBeVisible();
});

test('a prompt of one’s own is what the model is asked from then on', async ({ page, server }) => {
	await openFiles(page, scan('letter-1882'));
	await connect(page, server);
	await page.getByRole('button', { name: 'More ways to read' }).click();
	await page.getByRole('menuitem', { name: 'Read with another prompt' }).click();
	const prompt = page.getByRole('textbox', { name: 'What the model is asked' });
	await prompt.fill('Write down the dates only.');
	await page
		.getByRole('dialog')
		.getByRole('button', { name: /^Read with/ })
		.click();
	await expect(lines(page).last()).toContainText('Oluf Pehrsson');
	expect(server.asked.map(({ words }) => words)).toEqual(['Write down the dates only.']);
});

test('of a page with a frame round a part, only that part is sent, and its text takes its place', async ({
	page,
	server,
}) => {
	server.answer = 'Monmouth den 29/1 1882.';
	await openExample(page, 1);
	await connect(page, server);
	await drawFrame(page);
	await expect(lines(page).filter({ hasText: 'Monmouth den 29/1 1882.' })).toHaveCount(1);
	const { width, height } = await sizeOf(page, server.asked[0]!.picture);
	expect(width / height).toBeGreaterThan(4);
});

test('a page reader of this project is shown a part of a page on a blank page', async ({
	page,
	server,
}) => {
	server.model = 'Gabriel/diffu-nemotron-parse-htr';
	server.answer = '<x_0.15><y_0.46>Monmouth den 29/1 1882.<x_0.85><y_0.54><class_Text>';
	await openExample(page, 1);
	await connect(page, server);
	await drawFrame(page);
	await expect(lines(page).filter({ hasText: 'Monmouth den 29/1 1882.' })).toHaveCount(1);
	const { width, height } = await sizeOf(page, server.asked[0]!.picture);
	expect(width / height).toBeLessThan(2);
});

test('lines that stand in columns are offered to be read as a table, and Undo brings them back', async ({
	page,
	server,
}) => {
	const { imageSize, groups, ...letter } = await theLetter();
	const [left, right] = [imageSize.width * 0.3, imageSize.width * 0.8];
	// A register in which each cell became a line: the model looked to the left for a name, and to the right for its page.
	const cells = ['Utdrag', '182', 'Utdelning', '379', 'Underhåll', '506', 'Upbörd', '825'];
	const register = cells.map((text, i) => {
		const [x, y] = [i % 2 ? right : left, 300 + (i >> 1) * 100];
		const looked = { spot: [75, 19], at: [x, y, 0.6, x, y + 40, 0.2] };
		return { ...letter.lines[i]!, text, words: [{ ...letter.lines[i]!.words[0]!, text, looked }] };
	});
	const lineIds = register.map(({ id }) => id);
	await page.route('**/examples/letter-1882.json', (route) =>
		route.fulfill({
			json: { ...letter, imageSize, lines: register, groups: [{ ...groups[0]!, lineIds }] },
		}),
	);
	server.answer = '| Utdrag | 182 |\n|---|---|\n| Utdelning | 379 |';
	await openExample(page, 1);
	await connect(page, server);
	await page.getByRole('button', { name: 'Read it as a table' }).click();
	await expect(page.getByRole('treeitem', { name: 'Utdelning; 379' })).toBeVisible();
	expect(server.asked).toHaveLength(1);
	// The answer has two of the four rows, and that is said.
	const lost = page.getByText('4 of 8 words are missing in the table');
	await expect(lost).toBeVisible();
	await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
	await expect(lines(page)).toHaveCount(cells.length);
	await expect(lost).toBeHidden();

	// Running text is not offered it.
	await openExample(page, 3);
	await expect(page.getByRole('button', { name: 'Read it as a table' })).toHaveCount(0);
});

for (const [how, set] of [
	['breaks off', { breaksOff: true }],
	['is refused', { refuses: 500 }],
] as const) {
	test(`a corrected text is still there when the next reading ${how}`, async ({ page, server }) => {
		Object.assign(server, set);
		await openExample(page, 1);
		await connect(page, server);
		await lines(page).nth(1).getByText('Ålstrade', { exact: true }).dblclick();
		await page.keyboard.type('Älskade');
		await page.keyboard.press('Enter');
		await page.getByRole('button', { name: 'Read again', exact: true }).click();
		await expect(page.getByText('Nothing was changed: your text is still here.')).toBeVisible();
		await expect(lines(page).nth(1)).toContainText('Älskade Systersamt Svåger');
	});
}

test('a page keeps its text on the screen while the server that reads it again is away', async ({
	page,
	server,
}) => {
	await openExample(page, 1);
	await connect(page, server);
	const ofServer = `${server.address}/**`;
	await page.route(ofServer, (route) => route.abort());
	await page.getByRole('button', { name: 'Read again', exact: true }).click();
	const tryNow = page.getByRole('button', { name: 'Try now' });
	await expect(tryNow).toBeVisible();
	await expect(lines(page).first()).toContainText('Mommouth den 29/1882.');
	await expect(lines(page)).toHaveCount(17);
	await page.unroute(ofServer);
	await tryNow.click();
	await expect(lines(page).first()).toContainText('A letter');
	await expect(lines(page).last()).toContainText('Oluf Pehrsson');
});

test('a reading can be stopped from elsewhere, too', async ({ page, server }) => {
	server.pause = 400;
	await openFiles(page, scan('letter-1882'));
	await connect(page, server);
	await tools(page).getByRole('button', { name: 'Read the page' }).click();
	await expect(lines(page).first()).toContainText('A letter');
	await page.getByRole('link', { name: 'Search', exact: true }).click();
	const stop = page.getByRole('button', { name: 'Stop the reading' });
	await stop.click();
	await expect(stop).toHaveCount(0);
});

test('a reading that is stopped keeps what has come so far', async ({ page, server }) => {
	server.pause = 300;
	await openFiles(page, scan('letter-1882'));
	await connect(page, server);
	await tools(page).getByRole('button', { name: 'Read the page' }).click();
	await expect(lines(page).filter({ hasText: 'Stockholm' })).toHaveCount(1);
	await page.getByRole('button', { name: 'Stop', exact: true }).click();
	await expect(page.getByRole('button', { name: /^Read/ }).first()).toBeEnabled();
	await expect(lines(page).filter({ hasText: 'Stockholm' })).toHaveCount(1);
	await expect(lines(page).filter({ hasText: 'Oluf Pehrsson' })).toHaveCount(0);
	await page.reload();
	await expect(lines(page).filter({ hasText: 'Stockholm' })).toHaveCount(1);
});

test('a reading that ended with its window is offered to go on', async ({ page, server }) => {
	server.pause = 400;
	await openFiles(page, scan('letter-1882'), scan('moving-certificate-1773'));
	await connect(page, server);
	await page.getByRole('button', { name: 'Read all 2 pages' }).click();
	await expect.poll(() => server.asked.length).toBeGreaterThan(0);
	page.on('dialog', (dialog) => dialog.accept());
	await page.reload();

	const offer = page.getByText('2 pages are still to be read.');
	await expect(offer).toBeVisible();
	server.pause = 0;
	server.asked.length = 0;
	await page.getByRole('button', { name: 'Go on' }).click();
	await expect(offer).toBeHidden();
	await expect(page.getByRole('link', { name: /^Page \d Read/ })).toHaveCount(2);
	expect(server.asked).toHaveLength(2);

	// Nobody is asked about what is done.
	await page.reload();
	await expect(page.getByRole('link', { name: /^Page \d Read/ })).toHaveCount(2);
	await expect(page.getByText('A reading was broken off')).toHaveCount(0);
});
