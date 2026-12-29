import { expect, openExample, openFiles, pictureIsThere, scan, test } from './fixtures.ts';

test('a picture of one’s own is shown at once, and stands on the start page at the next visit', async ({
	page,
}) => {
	await openFiles(page, scan('letter-1882'));
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('letter-1882.jpg, Page 1');
	await pictureIsThere(page);

	await page.goto('/');
	await expect(page.getByRole('heading', { name: /^Your volumes/ })).toBeVisible();
	await page.getByRole('link', { name: 'Go on' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('letter-1882.jpg, Page 1');
	await pictureIsThere(page);
});

test('several pictures are one volume, in the order of their names', async ({ page }) => {
	await openFiles(page, scan('royal-letter'), scan('letter-1882'), scan('norwegian-letter'));
	await expect(
		page.getByRole('list', { name: 'The volume’s pages' }).getByRole('listitem'),
	).toHaveText([/letter-1882/, /norwegian-letter/, /royal-letter/]);
});

test('a file that is no picture is refused by its name, and nothing is opened', async ({
	page,
}) => {
	await page.goto('/');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose files' }).click();
	await (
		await chooser
	).setFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') });
	await expect(page.getByRole('main').getByRole('status')).toContainText(
		'broken.jpg could not be opened',
	);
	await expect(page.getByRole('heading', { name: 'What do you want to read?' })).toBeVisible();
});

test('an example whose text could not be fetched at once is fetched again', async ({ page }) => {
	let isFirst = true;
	await page.route('**/examples/letter-1882.json', (route) => {
		if (!isFirst) return route.continue();
		isFirst = false;
		return route.abort();
	});
	await openExample(page, 1);
});
