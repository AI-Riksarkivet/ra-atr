import type { Page } from '@playwright/test';
import { connect, expect, lines, openExample, openFiles, scan, test } from './fixtures.ts';

const tools = (page: Page) => page.getByRole('toolbar', { name: 'Tools' });

/** Draws a frame over the upper part of the page, five times as wide as it is high. */
async function drawFrame(page: Page): Promise<void> {
	const stage = (await page.getByTestId('page-stage').boundingBox())!;
	const [left, top] = [stage.x + stage.width / 2 - 150, stage.y + 60];
	await page.getByRole('radio', { name: 'Read a region' }).click();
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

test('a reading can be stopped from elsewhere, too', async ({ page, server }) => {
	server.pause = 400;
	await openFiles(page, scan('letter-1882'));
	await connect(page, server);
	await tools(page).getByRole('button', { name: 'Read the page' }).click();
	await expect(lines(page).first()).toContainText('A letter');
	await page.getByRole('link', { name: 'Search in all volumes' }).click();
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
