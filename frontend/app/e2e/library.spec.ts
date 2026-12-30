/** A volume of another library, opened by the address of its IIIF manifest. The library is a stand-in. */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, pictureIsThere, scan, test } from './fixtures.ts';

const LIBRARY = 'https://library.example';
const MANIFEST = `${LIBRARY}/iiif/12345678/manifest`;

test.use({ mayAsk: [LIBRARY] });

/** Every scan of it is the same letter, whole or as small as is asked for. */
async function serve(page: Page, names = ['f. 1r', 'f. 1v']): Promise<void> {
	const headers = { 'Access-Control-Allow-Origin': '*' };
	const body = await readFile(scan('letter-1882'));
	const canvas = (label: string, i: number) => ({
		label,
		images: [
			{
				resource: {
					'@id': `${LIBRARY}/iiif/12345678_${i}`,
					service: {
						'@id': `${LIBRARY}/iiif/12345678_${i}`,
						profile: 'http://iiif.io/api/image/2/level1.json',
					},
				},
			},
		],
	});
	const manifest = {
		'@context': 'http://iiif.io/api/presentation/2/context.json',
		label: 'Letters from Monmouth',
		license: 'https://creativecommons.org/licenses/by/4.0/',
		attribution: 'The Example Library',
		sequences: [{ canvases: names.map(canvas) }],
	};
	await page.route(`${LIBRARY}/**`, (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname.endsWith('/manifest')) return route.fulfill({ json: manifest, headers });
		if (/\/full\/(?:full|,\d+)\/0\/default\.jpg$/.test(pathname))
			return route.fulfill({ body, headers, contentType: 'image/jpeg' });
		return route.fulfill({ status: 404, headers });
	});
}

async function open(page: Page, address: string): Promise<void> {
	await page.goto('/');
	await page.getByRole('button', { name: 'From an archive or library' }).click();
	const field = page.getByRole('textbox', { name: 'From an archive or library' });
	await field.fill(address);
	await field.press('Enter');
}

test('a volume of another library opens by its manifest, says what may be done with it, and stays', async ({
	page,
}) => {
	await serve(page);
	await open(page, MANIFEST);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Letters from Monmouth');
	await page.getByRole('link', { name: /^Page 2 / }).click();
	await pictureIsThere(page);
	await page.locator('[data-about]').click();
	const about = page.locator('[data-details]');
	await expect(about).toContainText('f. 1v');
	await expect(about).toContainText('The Example Library');
	await expect(about.getByRole('link', { name: /^CC BY 4\.0/ })).toBeVisible();

	await page.reload();
	await pictureIsThere(page);
});

test('only the pages that a person chooses are opened, and more of them later', async ({
	page,
}) => {
	await serve(
		page,
		Array.from({ length: 40 }, (_, i) => `f. ${i + 1}`),
	);
	const asked: string[] = [];
	page.on('request', (request) => asked.push(request.url()));
	await open(page, MANIFEST);
	const step = page.locator('[data-choose-pages]');
	await expect(step).toContainText('Letters from Monmouth');
	await expect(step.getByRole('button', { name: 'Open all 40 pages' })).toBeFocused();
	await expect(step).toContainText('A scan that shows two pages is cut in two');
	expect(asked.filter((url) => url.endsWith('.jpg') && url.startsWith(LIBRARY))).toEqual([]);

	await step.getByRole('button', { name: 'Choose pages' }).click();
	const field = step.getByRole('textbox', { name: 'Pages' });
	await field.fill('3-5, 90');
	await expect(step.getByRole('status')).toContainText('no page “90”');
	await step.getByRole('button', { name: 'Page 4', exact: true }).click();
	await step.getByRole('button', { name: 'Page 7', exact: true }).click();
	await expect(field).toHaveValue('3, 5, 7');
	// What is typed comes into view among the pictures, and a range past the end says where that is.
	await field.fill('38-60');
	await expect(step.getByRole('status')).toContainText('ends with page 40');
	await expect(step.getByRole('button', { name: 'Page 38', exact: true })).toBeInViewport();
	await field.fill('3, 5, 7');
	await step.getByRole('button', { name: 'Open 3 pages' }).click();
	const pages = page.getByRole('link', { name: /^Page \d+ / });
	await expect(pages).toHaveCount(3);

	await open(page, MANIFEST);
	await expect(step).toContainText('3 of them are open already');
	await step.getByRole('button', { name: 'Choose pages' }).click();
	await expect(step.getByRole('button', { name: 'Page 5', exact: true })).toBeDisabled();
	await step.getByRole('textbox', { name: 'Pages' }).fill('5');
	await expect(step.getByRole('status')).toContainText('Page 5 is open already');
	await step.getByRole('textbox', { name: 'Pages' }).fill('4');
	await step.getByRole('textbox', { name: 'Pages' }).press('Enter');
	await expect(pages).toHaveCount(4);
	await expect(pages.nth(1)).toHaveAccessibleName(/^Page 4 /);

	// Page 5 is the third of those that are open, not "5 / 4".
	await pages.nth(2).click();
	await pictureIsThere(page);
	const pager = page.getByRole('navigation', { name: 'Pages', exact: true });
	await expect(pager).toContainText('(3 of 4)');
	await pager.getByRole('textbox').fill('12');
	await pager.getByRole('textbox').press('Enter');
	await expect(pager.getByRole('alert')).toHaveText(
		'There is no page 12 here. 4 pages are open, from 3 to 7',
	);
});

test('pages are added from the menu of a volume that has only some of them', async ({ page }) => {
	await serve(
		page,
		Array.from({ length: 12 }, (_, i) => `f. ${i + 1}`),
	);
	await open(page, MANIFEST);
	const step = page.locator('[data-choose-pages]');
	await step.getByRole('button', { name: 'Choose pages' }).click();
	await step.getByRole('textbox', { name: 'Pages' }).fill('2, 5');
	await step.getByRole('button', { name: 'Open 2 pages' }).click();
	const pages = page.getByRole('link', { name: /^Page \d+ / });
	await expect(pages).toHaveCount(2);

	const dialog = page.getByRole('dialog', { name: 'Add pages' });
	const ask = async (): Promise<void> => {
		await page.locator('[data-volume-menu]').click();
		await page.getByRole('menuitem', { name: 'Add pages' }).click();
	};
	await ask();
	await expect(dialog).toContainText('2 of them are open already');
	// Only those that are not open are there to choose from.
	await expect(dialog.getByRole('listitem')).toHaveCount(10);
	await dialog.getByRole('button', { name: 'Page 3', exact: true }).click();
	await dialog.getByRole('button', { name: 'Add 1 page' }).click();
	await expect(dialog).toBeHidden();
	await expect(pages).toHaveCount(3);
	await expect(pages.nth(1)).toHaveAccessibleName(/^Page 3 /);

	await ask();
	await dialog.getByRole('button', { name: 'Add all 9 that are left' }).click();
	await expect(pages).toHaveCount(12);
	await ask();
	await expect(dialog).toContainText('All pages of the volume are open already.');
});

test('a link to a page opens the volume in another browser, once the person has seen from where', async ({
	page,
	browser,
}) => {
	await serve(page);
	await open(page, MANIFEST);
	await page.getByRole('link', { name: /^Page 2 / }).click();
	await pictureIsThere(page);
	const link = page.url();
	expect(new URL(link).searchParams.get('manifest')).toBe(MANIFEST);

	const context = await browser.newContext();
	const other = await context.newPage();
	await serve(other);
	const asked: string[] = [];
	other.on('request', (request) => asked.push(request.url()));
	await other.goto(link);
	await expect(other.getByText('Open a volume from library.example?')).toBeVisible();
	expect(asked.filter((url) => url.startsWith(LIBRARY))).toEqual([]);
	await other.getByRole('button', { name: 'Open the volume' }).click();
	await expect(other.getByRole('heading', { level: 1 })).toHaveText(
		'Letters from Monmouth, Page 2',
	);
	await pictureIsThere(other);
	await context.close();
});

test('a volume that was found need not be opened', async ({ page }) => {
	await serve(
		page,
		Array.from({ length: 40 }, (_, i) => `f. ${i + 1}`),
	);
	await open(page, MANIFEST);
	await page.getByRole('button', { name: 'Cancel' }).click();
	const field = page.getByRole('textbox', { name: 'From an archive or library' });
	await expect(field).toHaveValue(MANIFEST);
	await expect(field).toBeFocused();
});

test('a library that does not let the app in is named, with what to do instead', async ({
	page,
}) => {
	await page.route(`${LIBRARY}/**`, (route) => route.abort());
	await open(page, MANIFEST);
	await expect(page.getByRole('main').getByRole('status')).toContainText(
		'library.example does not answer',
	);
});

test('what is neither a code nor an address is told so at once, and nobody is asked', async ({
	page,
}) => {
	const asked: string[] = [];
	page.on('request', (request) => asked.push(new URL(request.url()).hostname));
	await open(page, 'Johan Andersson');
	await expect(page.getByRole('main').getByRole('status')).toContainText(
		'“Johan Andersson” is no reference code',
	);
	expect(asked.filter((host) => host.endsWith('riksarkivet.se'))).toEqual([]);
});

test('of a long volume only the pages near the view are made, and the one that the keyboard is on', async ({
	page,
}) => {
	await serve(
		page,
		Array.from({ length: 200 }, (_, i) => `f. ${i + 1}`),
	);
	await open(page, MANIFEST);
	await page.getByRole('button', { name: 'Open all 200 pages' }).click();
	const pages = page.getByRole('list', { name: 'The volume’s pages' }).getByRole('article');
	const tile = (n: number) => page.getByRole('link', { name: new RegExp(`^Page ${n} `) });
	await tile(1).focus();
	await page.keyboard.press('End');
	await expect(tile(200)).toBeFocused();
	await expect(tile(190)).toBeAttached();

	await tile(200).hover();
	await page.mouse.wheel(0, -100_000);
	await expect(tile(1)).toBeInViewport();
	await expect(tile(190)).not.toBeAttached();
	await expect(tile(200)).toBeFocused();
	expect(await pages.count()).toBeLessThan(150);
});
