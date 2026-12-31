/** Riksarkivet looked through for a volume, without its reference code. The archive is a stand-in. */
import { expect, test } from './fixtures.ts';

const ARCHIVE = 'https://lbiiif.riksarkivet.se';
test.use({ mayAsk: [ARCHIVE] });

const collection = (id: string, name: string) => ({
	id: `${ARCHIVE}/collection/${id}`,
	type: 'Collection',
	label: { sv: [name] },
});
const LISTS: Record<string, unknown[]> = {
	riksarkivet: [collection('amnesomraden', 'Ämnesområde'), collection('tid', 'Tid')],
	amnesomraden: [collection('arkiv/tomt', 'Tomt arkiv'), collection('arkiv/ting', 'Bergsting')],
	'arkiv/tomt': [],
	'arkiv/ting': Array.from({ length: 12 }, (_, i) => ({
		id: `${ARCHIVE}/arkis!A00000${10 + i}/manifest`,
		type: 'Manifest',
		label: { sv: [`${i + 1} (${1650 + i}) - A00000${10 + i} - Nr ${174 + i}.`] },
	})),
};

test('Riksarkivet is looked through down to a volume, and the way back is kept', async ({
	page,
}) => {
	let isAway = true;
	await page.route(`${ARCHIVE}/**`, (route) => {
		const path = decodeURI(new URL(route.request().url()).pathname);
		const headers = { 'access-control-allow-origin': '*' };
		if (path === '/arkis!A0000012/manifest') {
			const items = Array.from({ length: 30 }, (_, i) => ({
				id: `${ARCHIVE}/arkis!A0000012_${String(i + 1).padStart(5, '0')}/canvas`,
			}));
			const metadata = [
				['Reference code', 'SE/RA/1/3'],
				['Date', '1652'],
			].map(([name, value]) => ({ label: { en: [name] }, value: { sv: [value] } }));
			return route.fulfill({ json: { label: { sv: ['Bergsting'] }, metadata, items }, headers });
		}
		const items = LISTS[path.replace('/collection/', '')];
		if (!items || isAway) return route.fulfill({ status: 503, headers });
		return route.fulfill({ json: { items }, headers });
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'From an archive or library' }).click();
	await page.getByRole('button', { name: 'Look through Riksarkivet' }).click();
	await expect(page.getByText('does not answer just now')).toBeVisible();
	isAway = false;
	await page.getByRole('button', { name: 'Try again' }).click();

	await page.getByRole('button', { name: 'Ämnesområde' }).click();
	const list = page.getByRole('list', { name: 'Ämnesområde' });
	await expect(list).toBeFocused();
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	await expect(page.getByText('Riksarkivet has no pictures here.')).toBeVisible();
	const way = page.getByRole('navigation', { name: 'Where in the archive' });
	await way.getByRole('button', { name: 'Ämnesområde' }).click();
	await list.getByRole('button', { name: 'Bergsting' }).click();

	const volumes = page.getByRole('list', { name: 'Bergsting' }).getByRole('button');
	await expect(volumes).toHaveCount(12);
	await page.getByRole('searchbox', { name: 'Search in this list' }).fill('nr 176');
	await expect(volumes).toHaveText([/3 \(1652\)\s+Nr 176\.\s+A0000012/]);
	await volumes.click();
	await expect(page.getByText('SE/RA/1/3 · 1652')).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(volumes).toHaveCount(12);
});
