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
	// They float over the scan's place, which has the whole height. A page that is seen whole ends above them.
	const place = page.getByTestId('image-stage');
	await expect(place).toHaveAttribute('data-picture', /x/);
	const { y, height } = (await place.boundingBox())!;
	const high = Number((await place.getAttribute('data-picture'))!.split('x')[1]);
	const room = y + height - controls.y;
	expect(y + (height - room - high) / 2 + high).toBeLessThanOrEqual(controls.y);
	expect(height - high).toBeGreaterThanOrEqual(room);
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

test('a menu flows out of its button, and nothing in it is chosen by that press', async ({
	page,
}) => {
	await page.goto(PAGE);
	const button = page.getByRole('button', { name: 'Settings' });
	await button.hover();
	await page.mouse.down();
	const menu = page.getByRole('menu');
	await expect(menu).toHaveAttribute('data-flows', /opens|open/);
	await page.mouse.up();
	// It comes to rest in its own place and size, and every entry is there.
	await expect.poll(() => menu.evaluate((element) => element.getAnimations().length)).toBe(0);
	await expect(menu).toHaveAttribute('data-flows', 'open');
	await expect(menu).toHaveCSS('transform', 'none');
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);
	await expect(button).toBeFocused();
});

test('a window that a menu opens keeps the focus while the menu goes', async ({ page }) => {
	await page.goto(PAGE);
	await page.getByRole('button', { name: 'Settings' }).click();
	await page.getByRole('menuitem', { name: /^Kept on this computer/ }).click();
	await expect(page.getByRole('menu')).toHaveCount(0);
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
});

test('a theme is chosen in a menu beside the settings, which stay open', async ({ page }) => {
	await page.goto(PAGE);
	await page.getByRole('button', { name: 'Settings' }).click();
	await page.getByRole('menuitem', { name: /^Theme/ }).click();
	await page.getByRole('menuitemradio', { name: 'Fjord' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'fjord');
	await expect(page.getByRole('menuitem', { name: 'Theme Fjord' })).toBeVisible();
});

test('a menu is there at once for whoever has asked for less motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(PAGE);
	await page.getByRole('button', { name: 'Settings' }).click();
	await expect(page.getByRole('menu')).toBeVisible();
	await expect(page.getByRole('menu')).not.toHaveAttribute('data-flows');
});
