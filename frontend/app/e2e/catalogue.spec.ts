import { expect, test } from './fixtures.ts';

test('a catalogue that does not answer is not said to be empty, and can be asked again', async ({
	page,
}) => {
	let isDown = true;
	await page.route('**/catalog/search?*', (route) =>
		isDown ? route.abort() : route.fulfill({ json: { results: [], total: 0 } }),
	);
	await page.goto('/catalogue');
	await expect(page.getByText('The catalogue did not answer.')).toBeVisible();
	await expect(page.getByText('0 volumes')).toHaveCount(0);
	await expect(page.getByText('Nothing found')).toHaveCount(0);

	isDown = false;
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(page.getByText('Nothing found')).toBeVisible();
	await expect(page.getByText('The catalogue did not answer.')).toHaveCount(0);
});
