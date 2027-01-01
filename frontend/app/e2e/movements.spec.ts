import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = '/viewer?volume=examples&page=2';

/** How far the light is from what it is to lie on. */
const away = async (light: Locator, thing: Locator): Promise<number> => {
	const [a, b] = [await light.boundingBox(), await thing.boundingBox()];
	return Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y) + Math.abs(a!.width - b!.width);
};

test('a light goes with the pointer from tool to tool, and out with it', async ({ page }) => {
	await page.goto(PAGE);
	const tools = page.getByRole('toolbar', { name: 'Tools' });
	const light = tools.locator('.glide-light');
	for (const name of [/^Picture/, /^Export/]) {
		const tool = tools.getByRole('button', { name });
		await tool.hover();
		await expect(light).toHaveAttribute('data-on');
		await expect.poll(() => away(light, tool)).toBeLessThan(3);
	}
	await page.getByRole('searchbox', { name: 'Search the page' }).hover();
	await expect(light).not.toHaveAttribute('data-on');
});

test('the controls for zooming stand at the foot of the page', async ({ page }) => {
	await page.goto(PAGE);
	const stage = (await page.locator('[data-stage]').boundingBox())!;
	const controls = (await page.getByTestId('zoom-controls').boundingBox())!;
	const under = stage.y + stage.height - controls.y - controls.height;
	expect(under).toBeGreaterThanOrEqual(0);
	expect(under).toBeLessThan(20);
	// Nothing of the page is behind them.
	const picture = (await page.getByTestId('image-stage').boundingBox())!;
	expect(picture.y + picture.height).toBeLessThanOrEqual(controls.y);
});

test('it follows the lines of a page, and what is pressed is what it lies on', async ({ page }) => {
	await page.goto(PAGE);
	const lines = page.getByRole('tree').getByRole('treeitem');
	const light = page.getByRole('tree').locator('.glide-light');
	await lines.nth(4).hover();
	await expect.poll(() => away(light, lines.nth(4))).toBeLessThan(3);
	await lines.nth(7).hover();
	await expect.poll(() => away(light, lines.nth(7))).toBeLessThan(3);
	await lines.nth(7).click();
	await expect(lines.nth(7)).toHaveAttribute('aria-selected', 'true');
});

test('a button that is let go of elsewhere comes back to its size', async ({ page }) => {
	await page.goto(PAGE);
	const button = page.getByRole('button', { name: /^Export/ });
	const wide = (await button.boundingBox())!.width;
	// It gives way too where something else has the focus, and loses it to the button.
	await page.getByRole('searchbox', { name: 'Search the page' }).focus();
	await button.hover();
	await page.mouse.down();
	await expect.poll(async () => (await button.boundingBox())!.width).toBeLessThan(wide - 2);
	await page.mouse.move(600, 500);
	await page.mouse.up();
	await expect.poll(async () => (await button.boundingBox())!.width).toBeCloseTo(wide, 1);
});

test('the light is there at once for whoever has asked for less motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(PAGE);
	await page.getByRole('button', { name: /^Export/ }).hover();
	const light = page.getByRole('toolbar', { name: 'Tools' }).locator('.glide-light');
	await expect(light).toHaveCSS('opacity', '1');
	expect(await light.evaluate((element) => element.getAnimations().length)).toBe(0);
});
