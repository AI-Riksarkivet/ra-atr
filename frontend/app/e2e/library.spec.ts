/** A volume of another library, opened by the address of its IIIF manifest. The library is a stand-in. */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, pictureIsThere, scan, test } from './fixtures.ts';

const LIBRARY = 'https://library.example';
const MANIFEST = `${LIBRARY}/iiif/12345678/manifest`;

test.use({ mayAsk: [LIBRARY] });

/** Every scan of it is the same letter, whole or as small as is asked for. */
async function serve(page: Page): Promise<void> {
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
		sequences: [{ canvases: ['f. 1r', 'f. 1v'].map(canvas) }],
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

test('a library that does not let the app in is named, with what to do instead', async ({
	page,
}) => {
	await page.route(`${LIBRARY}/**`, (route) => route.abort());
	await open(page, MANIFEST);
	await expect(page.getByRole('main').getByRole('status')).toContainText(
		'library.example does not answer',
	);
});
